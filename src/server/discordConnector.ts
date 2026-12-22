import {
  ActionRowBuilder,
  AttachmentBuilder,
  ButtonBuilder,
  ButtonStyle,
  Client,
  EmbedBuilder,
  GatewayIntentBits,
  MessageFlags,
  REST,
  Routes,
  SlashCommandBuilder,
} from 'discord.js';
import type { BotRuntimeStatus, CommandResult, DiscordEmbedPayload } from '../shared/types.js';
import { CommandEngine } from './commandEngine.js';
import type { FinanceService } from './financeService.js';
import { safeLog } from './security.js';

const EMBED_COLORS: Record<DiscordEmbedPayload['color'], number> = {
  emerald: 0x10b981,
  indigo: 0x5865f2,
  amber: 0xf59e0b,
  red: 0xef4444,
  slate: 0x64748b,
};

function buildDiscordSlashDefinitions() {
  return [
    new SlashCommandBuilder()
      .setName('setup')
      .setDescription('Konfigurasi awal channel keuangan, mata uang, zona waktu, dan bahasa')
      .addStringOption((o) => o.setName('channel').setDescription('Nama/ID channel keuangan'))
      .addStringOption((o) =>
        o
          .setName('mata_uang')
          .setDescription('Mata uang utama')
          .addChoices({ name: 'IDR', value: 'IDR' }, { name: 'USD', value: 'USD' }, { name: 'SGD', value: 'SGD' }),
      )
      .addStringOption((o) => o.setName('zona_waktu').setDescription('Contoh: Asia/Jakarta'))
      .addStringOption((o) =>
        o
          .setName('bahasa')
          .setDescription('Bahasa balasan')
          .addChoices({ name: 'Indonesia', value: 'id' }, { name: 'English', value: 'en' }),
      ),
    new SlashCommandBuilder()
      .setName('catat')
      .setDescription('Catat pengeluaran atau pemasukan cepat')
      .addStringOption((o) => o.setName('jumlah').setDescription('Contoh: 25000 atau 25rb').setRequired(true))
      .addStringOption((o) => o.setName('catatan').setDescription('Contoh: makan siang gopay').setRequired(true)),
    new SlashCommandBuilder()
      .setName('ringkasan')
      .setDescription('Lihat ringkasan keuangan harian, mingguan, atau bulanan')
      .addStringOption((o) =>
        o
          .setName('periode')
          .setDescription('Periode ringkasan')
          .addChoices(
            { name: 'Hari Ini', value: 'hari-ini' },
            { name: 'Minggu Ini', value: 'minggu-ini' },
            { name: 'Bulan Ini', value: 'bulan-ini' },
            { name: 'Semua', value: 'semua' },
          ),
      ),
    new SlashCommandBuilder()
      .setName('anggaran')
      .setDescription('Lihat atau atur anggaran bulanan per kategori')
      .addStringOption((o) => o.setName('kategori').setDescription('Nama kategori atau "total"'))
      .addStringOption((o) => o.setName('batas').setDescription('Batas nominal, contoh: 500rb')),
    new SlashCommandBuilder()
      .setName('dompet')
      .setDescription('Lihat saldo dompet atau tambah dompet baru')
      .addStringOption((o) => o.setName('tambah_nama').setDescription('Nama dompet baru'))
      .addStringOption((o) =>
        o
          .setName('jenis')
          .setDescription('Jenis dompet')
          .addChoices({ name: 'Tunai', value: 'tunai' }, { name: 'E-Wallet', value: 'ewallet' }, { name: 'Bank', value: 'bank' }),
      )
      .addStringOption((o) => o.setName('saldo_awal').setDescription('Saldo awal, contoh: 200rb')),
    new SlashCommandBuilder()
      .setName('tagihan')
      .setDescription('Lihat, tambah, atau tandai lunas pengingat tagihan')
      .addStringOption((o) => o.setName('tambah_nama').setDescription('Nama tagihan baru'))
      .addIntegerOption((o) => o.setName('tanggal').setDescription('Tanggal jatuh tempo (1-31)').setMinValue(1).setMaxValue(31))
      .addStringOption((o) => o.setName('nominal').setDescription('Nominal tagihan, contoh: 250rb')),
    new SlashCommandBuilder()
      .setName('ekspor')
      .setDescription('Unduh laporan transaksi sebagai file CSV')
      .addStringOption((o) =>
        o
          .setName('periode')
          .setDescription('Periode ekspor')
          .addChoices(
            { name: 'Hari Ini', value: 'hari-ini' },
            { name: 'Minggu Ini', value: 'minggu-ini' },
            { name: 'Bulan Ini', value: 'bulan-ini' },
            { name: 'Semua', value: 'semua' },
          ),
      ),
    new SlashCommandBuilder()
      .setName('bahasa')
      .setDescription('Ganti bahasa balasan bot (Indonesia / English)')
      .addStringOption((o) =>
        o
          .setName('kode')
          .setDescription('Pilih bahasa')
          .setRequired(true)
          .addChoices({ name: 'Bahasa Indonesia', value: 'id' }, { name: 'English', value: 'en' }),
      ),
    new SlashCommandBuilder().setName('batal').setDescription('Batalkan aksi transaksi terakhir (dalam 60 detik)'),
    new SlashCommandBuilder()
      .setName('hapus-data')
      .setDescription('Hapus seluruh data keuangan pribadi Anda secara permanen')
      .addStringOption((o) => o.setName('konfirmasi').setDescription('Ketik KONFIRMASI untuk menghapus')),
    new SlashCommandBuilder().setName('bantuan').setDescription('Panduan perintah DuitBot dan kebijakan privasi'),
  ].map((b) => b.toJSON());
}

function toDiscordPayload(result: CommandResult) {
  const embeds: EmbedBuilder[] = [];
  if (result.embed) {
    const eb = new EmbedBuilder()
      .setTitle(result.embed.title)
      .setColor(EMBED_COLORS[result.embed.color] ?? 0x5865f2);
    if (result.embed.description) eb.setDescription(result.embed.description);
    if (result.embed.fields?.length) {
      eb.addFields(
        result.embed.fields.map((f) => ({
          name: f.name,
          value: f.value,
          inline: Boolean(f.inline),
        })),
      );
    }
    if (result.embed.footer) eb.setFooter({ text: result.embed.footer });
    if (result.embed.timestamp) eb.setTimestamp(new Date(result.embed.timestamp));
    embeds.push(eb);
  }

  const components: ActionRowBuilder<ButtonBuilder>[] = [];
  if (result.buttons?.length) {
    const row = new ActionRowBuilder<ButtonBuilder>();
    for (const btn of result.buttons.slice(0, 5)) {
      const style =
        btn.style === 'success'
          ? ButtonStyle.Success
          : btn.style === 'danger'
            ? ButtonStyle.Danger
            : btn.style === 'primary'
              ? ButtonStyle.Primary
              : ButtonStyle.Secondary;
      row.addComponents(
        new ButtonBuilder()
          .setCustomId(`cmd:${btn.command.slice(0, 90)}`)
          .setLabel(btn.label)
          .setStyle(style),
      );
    }
    components.push(row);
  }

  const files: AttachmentBuilder[] = [];
  if (result.csvExport) {
    files.push(
      new AttachmentBuilder(Buffer.from(result.csvExport.content, 'utf8'), {
        name: result.csvExport.filename,
      }),
    );
  }

  return {
    content: embeds.length === 0 ? result.text : undefined,
    embeds,
    components,
    files,
  };
}

export class DiscordConnector {
  private client: Client | null = null;
  private connected = false;
  private botTag: string | null = null;
  private commandsSynced = 0;
  private lastError: string | null = null;
  private readonly startedAt = new Date().toISOString();

  constructor(
    private readonly finance: FinanceService,
    private readonly engine: CommandEngine,
  ) {}

  private resolveForDiscordUser(discordUserId: string): { finance: FinanceService; engine: CommandEngine } {
    const ctx = this.finance.findContextByDiscordUserId(discordUserId);
    if (ctx) {
      const f = this.finance.forContext(ctx.userId, ctx.spaceId);
      return { finance: f, engine: new CommandEngine(f) };
    }
    return { finance: this.finance, engine: this.engine };
  }

  getStatus(): BotRuntimeStatus {
    const tokenConfigured = Boolean(process.env.DISCORD_BOT_TOKEN?.trim());
    const space = this.finance.getSpace();
    return {
      connectorMode: tokenConfigured ? 'bot_token' : 'sandbox_only',
      tokenConfigured,
      connected: this.connected,
      botTag: this.botTag,
      guildId: process.env.DISCORD_GUILD_ID || space.discordGuildId,
      channelId: process.env.DISCORD_FINANCE_CHANNEL_ID || space.discordChannelId,
      commandsSynced: this.commandsSynced,
      lastError: this.lastError,
      startedAt: this.startedAt,
      uptimeSeconds: Math.floor((Date.now() - new Date(this.startedAt).getTime()) / 1000),
      securityPosture: {
        tokenInEnvOnly: true,
        tokenLeakGuardEnabled: true,
        auditLoggingEnabled: true,
        ephemeralDefaultEnabled: true,
      },
    };
  }

  async start(): Promise<void> {
    const token = process.env.DISCORD_BOT_TOKEN?.trim();
    if (!token) {
      safeLog('info', 'DISCORD_BOT_TOKEN not set; running DuitBot in local Dashboard + Discord Console Sandbox mode.');
      return;
    }

    const clientId = process.env.DISCORD_CLIENT_ID?.trim();
    const guildId = process.env.DISCORD_GUILD_ID?.trim();

    try {
      if (clientId) {
        const rest = new REST({ version: '10' }).setToken(token);
        const defs = buildDiscordSlashDefinitions();
        if (guildId) {
          await rest.put(Routes.applicationGuildCommands(clientId, guildId), { body: defs });
        } else {
          await rest.put(Routes.applicationCommands(clientId), { body: defs });
        }
        this.commandsSynced = defs.length;
        safeLog('info', `Synced ${defs.length} Discord slash commands.`);
      }

      const client = new Client({
        intents: [
          GatewayIntentBits.Guilds,
          GatewayIntentBits.GuildMessages,
          GatewayIntentBits.MessageContent,
          GatewayIntentBits.DirectMessages,
        ],
      });

      client.once('ready', (c) => {
        this.connected = true;
        this.botTag = c.user.tag;
        this.lastError = null;
        safeLog('info', `DuitBot connected to Discord as ${c.user.tag}`);
      });

      client.on('interactionCreate', async (interaction) => {
        try {
          if (interaction.isButton() && interaction.customId.startsWith('cmd:')) {
            const cmdStr = interaction.customId.slice(4);
            const { engine } = this.resolveForDiscordUser(interaction.user.id);
            const result = engine.execute(cmdStr, { autoCommitFreeText: true });
            const payload = toDiscordPayload(result);
            await interaction.reply({
              ...payload,
              flags: result.ephemeral ? MessageFlags.Ephemeral : undefined,
            });
            return;
          }

          if (!interaction.isChatInputCommand()) return;

          let synthetic = `!${interaction.commandName}`;
          if (interaction.commandName === 'setup') {
            const ch = interaction.options.getString('channel') || `#${interaction.channelId}`;
            const cur = interaction.options.getString('mata_uang') || 'IDR';
            const tz = interaction.options.getString('zona_waktu') || 'Asia/Jakarta';
            const lg = interaction.options.getString('bahasa') || 'id';
            synthetic = `!setup ${ch} ${cur} ${tz} ${lg}`;
          } else if (interaction.commandName === 'catat') {
            synthetic = `!catat ${interaction.options.getString('jumlah', true)} ${interaction.options.getString('catatan', true)}`;
          } else if (interaction.commandName === 'ringkasan') {
            synthetic = `!ringkasan ${interaction.options.getString('periode') || 'bulan-ini'}`;
          } else if (interaction.commandName === 'anggaran') {
            const cat = interaction.options.getString('kategori');
            const limit = interaction.options.getString('batas');
            synthetic = cat && limit ? `!anggaran atur ${cat} ${limit}` : '!anggaran';
          } else if (interaction.commandName === 'dompet') {
            const nm = interaction.options.getString('tambah_nama');
            const tp = interaction.options.getString('jenis') || 'ewallet';
            const bal = interaction.options.getString('saldo_awal') || '0';
            synthetic = nm ? `!dompet tambah ${nm} ${tp} ${bal}` : '!dompet';
          } else if (interaction.commandName === 'tagihan') {
            const nm = interaction.options.getString('tambah_nama');
            const day = interaction.options.getInteger('tanggal');
            const amt = interaction.options.getString('nominal') || '0';
            synthetic = nm && day ? `!tagihan tambah ${nm} ${day} ${amt}` : '!tagihan';
          } else if (interaction.commandName === 'ekspor') {
            synthetic = `!ekspor ${interaction.options.getString('periode') || 'bulan-ini'}`;
          } else if (interaction.commandName === 'bahasa') {
            synthetic = `!bahasa ${interaction.options.getString('kode', true)}`;
          } else if (interaction.commandName === 'hapus-data') {
            const cfm = interaction.options.getString('konfirmasi');
            synthetic = cfm ? `!hapus-data ${cfm}` : '!hapus-data';
          }

          const { finance: userFinance, engine: userEngine } = this.resolveForDiscordUser(interaction.user.id);
          const result = userEngine.execute(synthetic);
          const payload = toDiscordPayload(result);
          const dmMode = userFinance.getUser().dmMode;

          if (dmMode && interaction.guildId) {
            await interaction.user.send(payload);
            await interaction.reply({
              content:
                userFinance.getUser().language === 'id'
                  ? 'Balasan keuangan telah dikirim ke DM pribadi Anda.'
                  : 'Financial reply sent to your private DM.',
              flags: MessageFlags.Ephemeral,
            });
          } else {
            await interaction.reply({
              ...payload,
              flags: MessageFlags.Ephemeral,
            });
          }
        } catch (err) {
          safeLog('error', `Discord interaction error: ${(err as Error).message}`);
        }
      });

      // Listen ONLY in configured finance channel or DM (per PRD Section 4: Di luar lingkup - tidak membaca channel lain)
      client.on('messageCreate', async (message) => {
        if (message.author.bot) return;
        const allowedChannel = process.env.DISCORD_FINANCE_CHANNEL_ID || this.finance.getSpace().discordChannelId;
        const isDm = !message.guildId;
        if (!isDm && allowedChannel && message.channelId !== allowedChannel) return;

        const { engine: userEngine } = this.resolveForDiscordUser(message.author.id);
        const result = userEngine.execute(message.content, { autoCommitFreeText: false });
        if (!result.ok && !message.content.startsWith('!')) return;
        const payload = toDiscordPayload(result);
        await message.reply(payload);
      });

      this.client = client;
      await client.login(token);
    } catch (err) {
      this.connected = false;
      this.lastError = (err as Error).message;
      safeLog('error', `Failed to start Discord Bot connector: ${this.lastError}`);
    }
  }

  async stop(): Promise<void> {
    if (this.client) {
      await this.client.destroy();
      this.client = null;
      this.connected = false;
    }
  }
}
