const Client = require('ssh2-sftp-client');

async function uploadFilesToSftp(files, remoteFolder = process.env.SFTP_REPORT_FOLDER) {
    const sftp = new Client();

    const host = process.env.SFTP_HOST;
    const port = Number(process.env.SFTP_PORT || 22);
    const username = process.env.SFTP_USER;
    const password = process.env.SFTP_PASS;

    if (!host || !username || !password || !remoteFolder) {
        throw new Error(
            'Missing required SFTP environment variables: SFTP_HOST, SFTP_USER, SFTP_PASS, SFTP_REPORT_FOLDER'
        );
    }

    try {
        await sftp.connect({
            host,
            port,
            username,
            password
        });

        try {
            await sftp.mkdir(remoteFolder, true);
        } catch (e) {
            // Ignore if folder already exists
        }

        for (const file of files) {
            const remotePath = `${remoteFolder}/${file.fileName}`;

            console.log(`Uploading report to SFTP: ${remotePath}`);
            await sftp.put(file.localPath, remotePath);
        }

        console.log('Report files uploaded to SFTP successfully');
    } finally {
        await sftp.end();
    }
}

module.exports = { uploadFilesToSftp };