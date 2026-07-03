const Client = require('ssh2-sftp-client');
const path = require('path');

function sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

async function readFilesFromSftp() {
    const sftp = new Client();

    const host = process.env.SFTP_HOST;
    const port = Number(process.env.SFTP_PORT || 22);
    const username = process.env.SFTP_USER;
    const password = process.env.SFTP_PASS;
    const inputFolder = process.env.SFTP_FOLDER;

    if (!host || !username || !password || !inputFolder) {
        throw new Error(
            'Missing required SFTP environment variables: SFTP_HOST, SFTP_USER, SFTP_PASS, SFTP_FOLDER'
        );
    }

    try {
        console.log('Connecting to SFTP:', host);
        console.log('Reading SFTP folder:', inputFolder);

        await sftp.connect({
            host,
            port,
            username,
            password
        });

        const files = await sftp.list(inputFolder);

        console.log('Files found in SFTP folder:', files.map(f => f.name));

        const excelFiles = files.filter(f => {
            const name = f.name.toLowerCase();
            return name.endsWith('.xlsx') || name.endsWith('.xls');
        });

        console.log('Excel files selected for processing:', excelFiles.map(f => f.name));

        const localFiles = [];

        for (const file of excelFiles) {
            const remotePath = `${inputFolder}/${file.name}`;
            const localPath = path.join(__dirname, file.name);

            console.log(`Downloading file: ${remotePath}`);

            await sftp.get(remotePath, localPath);
            localFiles.push(localPath);
        }

        return localFiles;

    } finally {
        await sftp.end().catch(() => {});
    }
}

async function getFiles() {
    try {
        return await readFilesFromSftp();

    } catch (firstError) {
        console.error(
            'SFTP read failed on first attempt:',
            firstError.message
        );

        console.log('Retrying SFTP read once after 5 seconds...');

        await sleep(5000);

        try {
            const files = await readFilesFromSftp();
            console.log('SFTP read successful on retry');
            return files;

        } catch (retryError) {
            console.error(
                'SFTP read failed on retry:',
                retryError.message
            );

            throw retryError;
        }
    }
}

module.exports = { getFiles };