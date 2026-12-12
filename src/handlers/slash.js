// src/handlers/slash.js
const { REST, Routes, SlashCommandBuilder } = require('discord.js');
const fs = require('fs');
const colors = require('colors');
const { env } = require('../config');

module.exports = async (client) => {
    const slash = [];
    let loadedCommands = [];
    let skippedCommands = [];

    const path = require('path');
    const slashDir    = path.join(__dirname, '../slashCommands');
    const featuresDir = path.join(__dirname, '../features');

    function register(filePath, label) {
        const commandModule = require(filePath);
        if (commandModule.data && commandModule.data instanceof SlashCommandBuilder) {
            slash.push(commandModule.data.toJSON());
            client.slash.set(commandModule.data.name, commandModule);
            loadedCommands.push(commandModule.data.name);
        } else {
            skippedCommands.push(label);
        }
    }

    // 1) Command umum: src/slashCommands/<kategori>/*.js
    if (fs.existsSync(slashDir)) {
        for (const dir of fs.readdirSync(slashDir)) {
            const dirPath = path.join(slashDir, dir);
            if (!fs.statSync(dirPath).isDirectory()) continue;
            for (const file of fs.readdirSync(dirPath).filter(f => f.endsWith('.js'))) {
                register(path.join(dirPath, file), file);
            }
        }
    }

    // 2) Command per fitur: src/features/<fitur>/command.js
    if (fs.existsSync(featuresDir)) {
        for (const dir of fs.readdirSync(featuresDir)) {
            const file = path.join(featuresDir, dir, 'command.js');
            if (fs.existsSync(file)) register(file, `${dir}/command.js`);
        }
    }

    const allCommands = [
        'LOADED SLASH COMMANDS:',
        ...loadedCommands.map(name => `  • ${name}`),
        skippedCommands.length > 0 ? '\nSKIPPED:' : '',
        ...skippedCommands.map(file => `  • ${file}`)
    ].filter(s => s !== '').join('\n');

    const boxLength = Math.max(...allCommands.split('\n').map(line => line.length)) + 4;
    const top = `╔${'─'.repeat(boxLength)}╗`;
    const bottom = `╚${'─'.repeat(boxLength)}╝`;
    console.log(colors.green(top));
    allCommands.split('\n').forEach(line => {
        console.log(colors.green(`║ ${line.padEnd(boxLength - 2)} ║`));
    });
    console.log(colors.green(bottom));

    if (!env.token || !env.clientId) {
        console.log(colors.red('[SLASH] ERROR: TOKEN or CLIENTID missing from .env — slash commands not registered.'));
        return;
    }

    const rest = new REST({ version: '10' }).setToken(env.token);
    try {
        await rest.put(
            Routes.applicationCommands(env.clientId),
            { body: slash }
        );
        console.log(colors.magenta('[SLASH] Slash commands registered successfully!'));
    } catch (err) {
        console.log(colors.red(`[SLASH] Failed to register slash commands: ${err}`));
    }
};