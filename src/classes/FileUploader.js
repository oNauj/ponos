// src/classes/FileUploader.js
const axios = require('axios');
const fs = require('fs');
const path = require('path');

// Pasta onde as imagens serão salvas, relativa à raiz do projeto
const UPLOAD_DIR = path.join(process.cwd(), 'images');

class FileUploader {
    constructor() {
        // Garante que o diretório de upload existe ao inicializar
        if (!fs.existsSync(UPLOAD_DIR)) {
            fs.mkdirSync(UPLOAD_DIR);
            console.log(`[FILE UPLOADER] Diretório de upload criado: ${UPLOAD_DIR}`);
        }
    }

    /**
     * Faz o download de um anexo do Discord e salva localmente.
     * @param {object} attachment - O objeto Attachment do Discord.js.
     * @param {string} category - Categoria para incluir no nome do arquivo (f, q, m).
     * @param {number} questionId - ID da questão para incluir no nome do arquivo.
     * @returns {Promise<string|null>} O caminho local do arquivo ou null em caso de falha.
     */
    async downloadAndSave(attachment, category, questionId) {
        const url = attachment.url;
        const extension = attachment.name.split('.').pop().toLowerCase() || 'png';
        
        // Cria um nome de arquivo único e fácil de identificar: [categoria]_[ID]_[timestamp].[ext]
        const filename = `${category}_${questionId}_${Date.now()}.${extension}`;
        const filePath = path.join(UPLOAD_DIR, filename);

        console.log(`[FILE UPLOADER] Tentando salvar imagem em: ${filePath}`);

        try {
            // 1. Faz o download do arquivo usando axios (com responseType 'arraybuffer' para dados brutos)
            const response = await axios({
                method: 'get',
                url: url,
                responseType: 'arraybuffer'
            });

            // 2. Salva os dados brutos no sistema de arquivos local
            fs.writeFileSync(filePath, response.data);

            // 3. Retorna o caminho *local* relativo (que será salvo no log)
            // Usamos a barra invertida (/) para garantir que funcione como um URL ou caminho em qualquer SO.
            return `images/${filename}`; 

        } catch (error) {
            console.error(`[FILE UPLOADER] Erro ao baixar ou salvar o arquivo: ${error.message}`);
            return null;
        }
    }
}

module.exports = FileUploader;