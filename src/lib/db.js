// src/lib/db.js
const fse = require('fs-extra');
const path = require('path');

// Define os caminhos para nossos arquivos de "banco de dados"
const dataDir = path.join(__dirname, '..', '..', 'data');
fse.ensureDirSync(dataDir); // Garante que a pasta 'data' exista

const dbPaths = {
    config: path.join(dataDir, 'config.json'),
    users: path.join(dataDir, 'users.json'),
    tasks: path.join(dataDir, 'tasks.json'),
    rewards: path.join(dataDir, 'rewards.json'),
};

// Dados padrão para garantir que os arquivos não estejam vazios
const defaults = {
    config: { postChannelId: null },
    users: {}, // Ex: { "userId": { points: 0, isParticipant: true, daily: { date: "YYYY-MM-DD", completed: [] } } }
    tasks: [],   // Ex: [ { id: "beber_agua", text: "Beber 2L de água", points: 5 } ]
    rewards: [], // Ex: [ { id: "cargo_vip", name: "Cargo VIP (30 dias)", cost: 100 } ]
};

// Função para ler um arquivo JSON
function read(dbName) {
    try {
        fse.ensureFileSync(dbPaths[dbName]);
        const data = fse.readJsonSync(dbPaths[dbName], { throws: false });
        return data || defaults[dbName];
    } catch (err) {
        console.error(`Erro ao ler ${dbName}.json:`, err);
        return defaults[dbName];
    }
}

// Função para escrever em um arquivo JSON
function write(dbName, data) {
    try {
        fse.writeJsonSync(dbPaths[dbName], data, { spaces: 2 });
    } catch (err) {
        console.error(`Erro ao escrever em ${dbName}.json:`, err);
    }
}

module.exports = { read, write };