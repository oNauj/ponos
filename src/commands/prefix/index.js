const fs = require('fs');
const path = require('path');

// Loader dinâmico: carrega todos os comandos desta pasta (exceto este arquivo)
const prefixCommands = {};
const aliases = {
    'c': 'cronograma',
    'crono': 'cronograma',
    'cc': 'cicloscompletos',
    'cumpri': 'cumpri',
    'done': 'cumpri',
    'cicloscompletos': 'cicloscompletos',
    'cronograma': 'cronograma',
    'q': 'questao',
    'questao': 'questao',
    'questoes': 'questao',
    'help': 'help',
    'ajuda': 'help',
    'ranking': 'ranking',
    'r': 'ranking',
};

const files = fs.readdirSync(__dirname).filter(f => f.endsWith('.js') && f !== 'index.js');
for (const file of files) {
    const filePath = path.join(__dirname, file);
    try {
        const cmd = require(filePath);
        if (cmd && cmd.name && typeof cmd.execute === 'function') {
            prefixCommands[cmd.name] = cmd.execute;
        }
    } catch (e) {
        console.warn(`[PREFIX LOADER] Falha ao carregar ${file}: ${e.message}`);
    }
}

module.exports = { prefixCommands, aliases };

