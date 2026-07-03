const cds = require('@sap/cds');
const path = require('path');
const fs = require('fs');
const multer = require('multer');
const processor = require('./utils/processor');
const { runFullJob } = require('./utils/jobRunner');
const express = require('express');
require('./jobs/scheduler');

// Ensure upload folder exists
const uploadDir = path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadDir)) {
    fs.mkdirSync(uploadDir, { recursive: true });
}

const upload = multer({ dest: uploadDir });

// BASIC AUTH CONFIG (for UI / simple protected access)

const BASIC_USER = process.env.BASIC_USER || 'feedbackadmin';
const BASIC_PASS = process.env.BASIC_PASS || 'Feedback@123';

function extractAuthHeader(req) {
    return (
        req.headers?.authorization ||
        req.http?.req?.headers?.authorization ||
        ''
    );
}

function isBasicAuthValid(req) {
    const authHeader = extractAuthHeader(req);

    if (!authHeader || !authHeader.startsWith('Basic ')) {
        return false;
    }

    try {
        const base64Credentials = authHeader.split(' ')[1];
        const credentials = Buffer.from(base64Credentials, 'base64').toString('utf8');
        const [username, password] = credentials.split(':');

        return username === BASIC_USER && password === BASIC_PASS;
    } catch (err) {
        return false;
    }
}

// Existing cloud/XSUAA auth logic for triggerProcessing
function enforceCloudAuth(user) {
    if (!user || !user.id) {
        const err = new Error('Unauthorized');
        err.statusCode = 401;
        throw err;
    }

    const hasRole =
        (user.is && user.is('TriggerProcessingRole')) ||
        (user.is && user.is('$XSAPPNAME.TriggerProcessingRole'));

    const isTechnicalClient = user.id === 'system';

    if (!hasRole && !isTechnicalClient) {
        const err = new Error('Forbidden');
        err.statusCode = 403;
        throw err;
    }
}

// Hybrid auth:
// 1. If Basic Auth is valid -> allow
// 2. Else if cloud and XSUAA user valid -> allow
// 3. Else reject
function authorizeRequest(req) {
    // Basic Auth path
    if (isBasicAuthValid(req)) {
        return;
    }

    // Existing XSUAA / technical token path (mainly for triggerProcessing)
    const isCloud = !!process.env.VCAP_APPLICATION;
    if (isCloud) {
        enforceCloudAuth(req.user);
        return;
    }

    // Local without valid basic auth
    const err = new Error('Unauthorized');
    err.statusCode = 401;
    throw err;
}

module.exports = cds.service.impl(async function () {
    const app = cds.app;

    // Static UI serving
    app.use(express.static(__dirname + '/public'));

  
    // Custom file upload route
    app.post('/uploadFile', upload.single('file'), async (req, res) => {
        try {
            authorizeRequest(req);

            if (!req.file) {
                return res.status(400).json({ error: 'No file uploaded' });
            }

            const uploadedFilePath = req.file.path;
            const originalName = req.file.originalname;

            console.log('Uploaded file received:', originalName);
            console.log('Stored temporarily at:', uploadedFilePath);

            const result = await processor.processUploadedFile(uploadedFilePath, originalName);

            // Cleanup temp file
            try {
                fs.unlinkSync(uploadedFilePath);
            } catch (cleanupErr) {
                console.error('Temp file cleanup failed:', cleanupErr.message);
            }

            return res.json({
                message: 'Processing completed successfully',
                totalRecords: result.totalRecords,
                success: result.success,
                failed: result.failed
            });

        } catch (err) {
            console.error('uploadFile failed:', err);

            const status = err.statusCode || 500;
            return res.status(status).json({
                error: err.message || 'Upload processing failed'
            });
        }
    });

 
    // Existing SFTP trigger

    this.on('triggerProcessing', async (req) => {
        try {
            authorizeRequest(req);

            // use common full job runner now
            const result = await runFullJob();

            return {
                message: 'Processing completed successfully',
                totalRecords: result.totalRecords,
                success: result.success,
                failed: result.failed,
                reportsUploaded: result.reportsUploaded || []
            };

        } catch (err) {
            console.error('triggerProcessing failed:', err);
            return req.reject(err.statusCode || 500, err.message || 'Processing failed');
        }
    });
});