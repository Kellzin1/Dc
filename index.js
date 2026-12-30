const {
  Client,
  GatewayIntentBits,
  REST,
  Routes,
  SlashCommandBuilder,
  PermissionFlagsBits,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  EmbedBuilder,
  MessageFlags,
} = require('discord.js');
const { Pool } = require('pg');

const requiredEnv = ['DISCORD_TOKEN', 'CLIENT_ID', 'GUILD_ID', 'DATABASE_URL'];
for (const key of requiredEnv) {
  if (!process.env[key]) {
    console.error(`Falta la variable de entorno obligatoria: ${key}`);
    process.exit(1);
  }
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  // Activa PGSSL=true solo si tu proveedor de PostgreSQL requiere SSL.
  ssl: process.env.PGSSL === 'true' ? { rejectUnauthorized: false } : undefined,
});

const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMembers],
});

const commands = [
  new SlashCommandBuilder()
    .setName('panel')
    .setDescription('Publica el panel para registrar personajes de Dofus.')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),
  new SlashCommandBuilder()
    .setName('corregir')
    .setDescription('Corrige el personaje registrado de un miembro.')
    .addUserOption(option =>
      option.setName('usuario').setDescription('Usuario al que se le corregirá el apodo.').setRequired(true))
    .addStringOption(option =>
      option.setName('personaje').setDescription('Nuevo nombre del personaje.').setRequired(true).setMaxLength(32))
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),
].map(command => command.toJSON());

async function initializeDatabase() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS character_registrations (
      guild_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      character_name VARCHAR(32) NOT NULL,
      registered_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (guild_id, user_id)
    )
  `);
}

async function registerCommands() {
  const rest = new REST({ version: '10' }).setToken(process.env.DISCORD_TOKEN);
  await rest.put(
    Routes.applicationGuildCommands(process.env.CLIENT_ID, process.env.GUILD_ID),
    { body: commands },
  );
  console.log('Comandos de Discord registrados.');
}

function cleanCharacterName(value) {
  return value.trim().replace(/\s+/g, ' ');
}

function isValidCharacterName(value) {
  return value.length >= 2 && value.length <= 32 && !/[\n\r]/.test(value);
}

client.once('ready', () => {
  console.log(`Bot conectado como ${client.user.tag}`);
});

client.on('interactionCreate', async interaction => {
  try {
    if (interaction.isChatInputCommand()) {
      if (interaction.commandName === 'panel') {
        const embed = new EmbedBuilder()
          .setColor(0x6B4EFF)
          .setTitle('Registro de personaje')
          .setDescription(
            '¡Bienvenido a la comunidad!\n\n' +
            'Pulsa el botón de abajo y escribe el nombre de tu personaje de Dofus. ' +
            'Al registrarlo, tu apodo en este servidor se actualizará automáticamente.\n\n' +
            '**Importante:** cada cuenta de Discord puede registrar un solo personaje.',
          )
          .setFooter({ text: 'Dofus Registro' });

        const row = new ActionRowBuilder().addComponents(
          new ButtonBuilder()
            .setCustomId('open_character_modal')
            .setLabel('Registrar mi personaje')
            .setStyle(ButtonStyle.Primary)
            .setEmoji('📝'),
        );

        await interaction.reply({ embeds: [embed], components: [row] });
        return;
      }

      if (interaction.commandName === 'corregir') {
        const targetUser = interaction.options.getUser('usuario', true);
        const characterName = cleanCharacterName(interaction.options.getString('personaje', true));

        if (!isValidCharacterName(characterName)) {
          await interaction.reply({
            content: 'El nombre debe tener entre 2 y 32 caracteres.',
            flags: MessageFlags.Ephemeral,
          });
          return;
        }

        const targetMember = await interaction.guild.members.fetch(targetUser.id).catch(() => null);
        if (!targetMember) {
          await interaction.reply({
            content: 'No pude encontrar a ese usuario en este servidor.',
            flags: MessageFlags.Ephemeral,
          });
          return;
        }

        const existing = await pool.query(
          'SELECT user_id FROM character_registrations WHERE guild_id = $1 AND user_id = $2',
          [interaction.guildId, targetUser.id],
        );
        if (existing.rowCount === 0) {
          await interaction.reply({
            content: 'Ese usuario todavía no tiene un personaje registrado.',
            flags: MessageFlags.Ephemeral,
          });
          return;
        }

        await targetMember.setNickname(characterName, `Corrección de personaje por ${interaction.user.tag}`);
        await pool.query(
          'UPDATE character_registrations SET character_name = $1, updated_at = NOW() WHERE guild_id = $2 AND user_id = $3',
          [characterName, interaction.guildId, targetUser.id],
        );

        await interaction.reply({
          content: `El personaje de ${targetUser} se actualizó a **${characterName}**.`,
          flags: MessageFlags.Ephemeral,
        });
        return;
      }
    }

    if (interaction.isButton() && interaction.customId === 'open_character_modal') {
      const existing = await pool.query(
        'SELECT character_name FROM character_registrations WHERE guild_id = $1 AND user_id = $2',
        [interaction.guildId, interaction.user.id],
      );

      if (existing.rowCount > 0) {
        await interaction.reply({
          content: `Ya tienes registrado el personaje **${existing.rows[0].character_name}**. Si necesitas corregirlo, contacta con un administrador.`,
          flags: MessageFlags.Ephemeral,
        });
        return;
      }

      const modal = new ModalBuilder()
        .setCustomId('submit_character_registration')
        .setTitle('Registrar personaje de Dofus');

      const characterInput = new TextInputBuilder()
        .setCustomId('character_name')
        .setLabel('Nombre de tu personaje')
        .setPlaceholder('Ejemplo: ChaferLancero')
        .setStyle(TextInputStyle.Short)
        .setMinLength(2)
        .setMaxLength(32)
        .setRequired(true);

      modal.addComponents(new ActionRowBuilder().addComponents(characterInput));
      await interaction.showModal(modal);
      return;
    }

    if (interaction.isModalSubmit() && interaction.customId === 'submit_character_registration') {
      const characterName = cleanCharacterName(interaction.fields.getTextInputValue('character_name'));

      if (!isValidCharacterName(characterName)) {
        await interaction.reply({
          content: 'El nombre debe tener entre 2 y 32 caracteres.',
          flags: MessageFlags.Ephemeral,
        });
        return;
      }

      // Reservar el registro primero para impedir dos envíos simultáneos.
      try {
        await pool.query(
          'INSERT INTO character_registrations (guild_id, user_id, character_name) VALUES ($1, $2, $3)',
          [interaction.guildId, interaction.user.id, characterName],
        );
      } catch (error) {
        if (error.code === '23505') {
          await interaction.reply({
            content: 'Tu cuenta ya tiene un personaje registrado. Si necesitas corregirlo, contacta con un administrador.',
            flags: MessageFlags.Ephemeral,
          });
          return;
        }
        throw error;
      }

      try {
        const member = await interaction.guild.members.fetch(interaction.user.id);
        await member.setNickname(characterName, 'Registro de personaje de Dofus');
      } catch (error) {
        await pool.query(
          'DELETE FROM character_registrations WHERE guild_id = $1 AND user_id = $2',
          [interaction.guildId, interaction.user.id],
        );
        console.error('No se pudo cambiar el apodo:', error);
        await interaction.reply({
          content: 'No pude cambiar tu apodo. Comprueba que el bot tenga el permiso **Gestionar apodos** y que su rol esté por encima del tuyo. No se guardó el registro; inténtalo de nuevo o contacta con un administrador.',
          flags: MessageFlags.Ephemeral,
        });
        return;
      }

      await interaction.reply({
        content: `¡Registro completado! Tu apodo ahora es **${characterName}**. ¡Bienvenido!`,
        flags: MessageFlags.Ephemeral,
      });
    }
  } catch (error) {
    console.error('Error procesando interacción:', error);
    if (interaction.isRepliable() && !interaction.replied && !interaction.deferred) {
      await interaction.reply({
        content: 'Ocurrió un error. Inténtalo de nuevo o avisa a un administrador.',
        flags: MessageFlags.Ephemeral,
      }).catch(() => {});
    }
  }
});

(async () => {
  try {
    await initializeDatabase();
    await registerCommands();
    await client.login(process.env.DISCORD_TOKEN);
  } catch (error) {
    console.error('No se pudo iniciar el bot:', error);
    process.exit(1);
  }
})();

process.on('SIGTERM', async () => {
  console.log('Cerrando bot...');
  await client.destroy();
  await pool.end();
  process.exit(0);
});
