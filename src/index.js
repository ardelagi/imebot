// src/index.js
const config = require('./config');
config.validateEnv(['TOKEN']);
require('./console/watermark');

const { Client, Partials, Collection, GatewayIntentBits } = require('discord.js');
const colors = require('colors');
const { ClusterClient } = require('discord-hybrid-sharding');

const client = new Client({
    intents: [
        GatewayIntentBits.Guilds,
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

client.commands  = new Collection();
client.events    = new Collection();
client.slash     = new Collection();
client.aliases   = new Collection();

client.cluster = new ClusterClient(client);

require('./handlers/event')(client);
require('./handlers/components')(client);
require('./handlers/slash')(client).catch(console.error);

client.login(config.env.token)
    .then(() => console.log('[INFO] Bot logged in successfully.'.green))
    .catch(err => {
        console.error('[CRASH] Login failed:', err);
        process.exit();
    });

client.on('error',      err => console.error('[CLIENT ERROR]', err));
client.on('shardError', err => console.error('[SHARD ERROR]', err));
process.on('uncaughtException',   err => console.error('[UNCAUGHT EXCEPTION]', err));
process.on('unhandledRejection', (r, p) => console.error('[UNHANDLED REJECTION]', p, 'reason:', r));
