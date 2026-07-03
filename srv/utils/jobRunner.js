const fs = require('fs');
const processor = require('./processor');
const { generateRunReports } = require('./reportGenerator');
const { uploadFilesToSftp } = require('./sftpWriter');

async function runFullJob() {
    const runStartTime = new Date();

    console.log('Running full feedback processing job...');

    try {
        const result = await processor.processFiles();
        const runEndTime = new Date();

        console.log('Processing step completed successfully:', result);

        // If nothing processed, skip report generation
        if (!result || result.totalRecords === 0) {
            console.log('No files/records found. Skipping CSV report generation and upload.');
            return {
                ...result,
                reportsUploaded: []
            };
        }

        // Generate CSV reports for this run only
        const reportFiles = await generateRunReports(runStartTime, runEndTime);

        // Upload CSV reports to SFTP report folder

        const reportFolder = process.env.SFTP_REPORT_FOLDER;

        if (!reportFolder) {
            throw new Error('Missing required environment variable: SFTP_REPORT_FOLDER');
        }

        await uploadFilesToSftp(reportFiles, reportFolder);


        // Cleanup local temp report files
        for (const file of reportFiles) {
            try {
                fs.unlinkSync(file.localPath);
            } catch (cleanupErr) {
                console.error(`Failed to delete local report file ${file.localPath}:`, cleanupErr.message);
            }
        }

        console.log('CSV reports generated, uploaded, and cleaned up successfully');

        return {
            ...result,
            reportsUploaded: reportFiles.map(file => file.fileName)
        };

    } catch (error) {
        console.error('Full feedback processing job failed:', error.message);
        throw error;
    }
}

module.exports = { runFullJob };
