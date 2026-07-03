const cds = require('@sap/cds');
const fs = require('fs');
const path = require('path');

function csvEscape(value) {
    if (value === null || value === undefined) {
        return '';
    }

    const stringValue = String(value);

    if (
        stringValue.includes(',') ||
        stringValue.includes('"') ||
        stringValue.includes('\n') ||
        stringValue.includes('\r')
    ) {
        return `"${stringValue.replace(/"/g, '""')}"`;
    }

    return stringValue;
}

function toCsv(rows, headers) {
    const headerLine = headers.join(',');
    const lines = rows.map(row =>
        headers.map(header => csvEscape(row[header])).join(',')
    );

    return [headerLine, ...lines].join('\n');
}

function formatTimestamp(date = new Date()) {
    const yyyy = date.getFullYear();
    const mm = String(date.getMonth() + 1).padStart(2, '0');
    const dd = String(date.getDate()).padStart(2, '0');
    const hh = String(date.getHours()).padStart(2, '0');
    const mi = String(date.getMinutes()).padStart(2, '0');
    const ss = String(date.getSeconds()).padStart(2, '0');

    return `${yyyy}${mm}${dd}_${hh}${mi}${ss}`;
}

async function generateRunReports(runStartTime, runEndTime = new Date()) {
    const db = await cds.connect.to('db');
    const { FileMaster, ProcessLog } = db.entities;

    const reportDir = path.join(__dirname, '..', 'reports');
    if (!fs.existsSync(reportDir)) {
        fs.mkdirSync(reportDir, { recursive: true });
    }

    // Fetch only current run records
    const fileMasterRows = await SELECT.from(FileMaster).where`
        uploadTime >= ${runStartTime} and uploadTime <= ${runEndTime}
    `;

    const processLogRows = await SELECT.from(ProcessLog).where`
        processedTime >= ${runStartTime} and processedTime <= ${runEndTime}
    `;

    const ts = formatTimestamp(runEndTime);

    // FileMaster CSV
    const fileMasterHeaders = ['ID', 'fileName', 'uploadTime', 'status'];
    const fileMasterCsv = toCsv(fileMasterRows, fileMasterHeaders);
    const fileMasterFileName = `FileMaster_${ts}.csv`;
    const fileMasterPath = path.join(reportDir, fileMasterFileName);
    fs.writeFileSync(fileMasterPath, fileMasterCsv, 'utf8');

    // ProcessLog CSV
    const processLogHeaders = [
        'ID',
        'ppeddUserId',
        'leadReviewerUserId',
        'comments',
        'status',
        'errorMessage',
        'processedTime',
        'processingTimeMs'
    ];
    const processLogCsv = toCsv(processLogRows, processLogHeaders);
    const processLogFileName = `ProcessLog_${ts}.csv`;
    const processLogPath = path.join(reportDir, processLogFileName);
    fs.writeFileSync(processLogPath, processLogCsv, 'utf8');

    return [
        {
            localPath: fileMasterPath,
            fileName: fileMasterFileName
        },
        {
            localPath: processLogPath,
            fileName: processLogFileName
        }
    ];
}

module.exports = { generateRunReports };