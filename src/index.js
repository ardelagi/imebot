// src/index.js
require('dotenv').config({ quiet: true });
require('./console/watermark');

const { Client, Partials, Collection, GatewayIntentBits } = require('discord.js');
const colors = require('colors');
const { ClusterClient } = require('discord-hybrid-sharding');

const client = new Client({
    intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMembers,
        GatewayIntentBits.GuildPresences,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.GuildMessageReactions,
        GatewayIntentBits.DirectMessages,
        GatewayIntentBits.MessageContent,
        GatewayIntentBits.GuildVoiceStates,
    ],
    partials: [
        Partials.Channel,
        Partials.Message,
        Partials.User,
        Partials.GuildMember,
        Partials.Reaction,
    ],
});

module.exports = client;

if (!process.env.TOKEN) {
    console.log('[WARN] Discord token not found! Set TOKEN in your .env file.'.yellow);
    process.exit();
}

client.commands  = new Collection();
client.events    = new Collection();
client.slash     = new Collection();
client.aliases   = new Collection();

client.cluster = new ClusterClient(client);

require('./handlers/event')(client);
require('./handlers/slash')(client).catch(console.error);

client.login(process.env.TOKEN)
    .then(() => console.log('[INFO] Bot logged in successfully.'.green))
    .catch(err => {
        console.error('[CRASH] Login failed:', err);
        process.exit();
    });

client.on('error',      err => console.error('[CLIENT ERROR]', err));
client.on('shardError', err => console.error('[SHARD ERROR]', err));
process.on('uncaughtException',   err => console.error('[UNCAUGHT EXCEPTION]', err));
process.on('unhandledRejection', (r, p) => console.error('[UNHANDLED REJECTION]', p, 'reason:', r));
