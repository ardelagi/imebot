// src/handlers/slash.js
const { REST, Routes, SlashCommandBuilder } = require('discord.js');
const fs = require('fs');
const colors = require('colors');
require('dotenv').config({ quiet: true });

module.exports = async (client) => {
    const slash = [];
    let loadedCommands = [];
    let skippedCommands = [];

    const slashDir = './src/slashCommands';
    if (!fs.existsSync(slashDir)) {
        console.log(colors.yellow('[SLASH] slashCommands folder not found. Skipping.'));
        return;
    }

    fs.readdirSync(slashDir).forEach(dir => {
        const dirPath = `${slashDir}/${dir}`;
        if (!fs.statSync(dirPath).isDirectory()) return;

        const commands = fs.readdirSync(dirPath).filter(file => file.endsWith('.js'));

        for (let file of commands) {
            const commandModule = require(`../slashCommands/${dir}/${file}`);

            if (commandModule.data && commandModule.data instanceof SlashCommandBuilder) {
                slash.push(commandModule.data.toJSON());
                client.slash.set(commandModule.data.name, commandModule);
                loadedCommands.push(commandModule.data.name);
            } else {
                skippedCommands.push(file);
            }
        }
    });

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

    if (!process.env.TOKEN || !process.env.CLIENTID) {
        console.log(colors.red('[SLASH] ERROR: TOKEN or CLIENTID missing from .env — slash commands not registered.'));
        return;
    }

    const rest = new REST({ version: '10' }).setToken(process.env.TOKEN);
    try {
        await rest.put(
            Routes.applicationCommands(process.env.CLIENTID),
            { body: slash }
        );
        console.log(colors.magenta('[SLASH] Slash commands registered successfully!'));
    } catch (err) {
        console.log(colors.red(`[SLASH] Failed to register slash commands: ${err}`));
    }
};