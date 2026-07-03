const cds = require('@sap/cds');
const sftpReader = require('./sftpReader');
const excelParser = require('./excelParser');
const sfApi = require('./sfApiClient');

// Reusable row processor for both SFTP files and uploaded UI file
async function processRows(rows, sourceFileName) {
    let totalRecords = 0;
    let success = 0;
    let failed = 0;

    const db = await cds.connect.to('db');
    const { FileMaster, ProcessLog } = db.entities;

    await INSERT.into(FileMaster).entries({
        ID: cds.utils.uuid(),
        fileName: sourceFileName,
        uploadTime: new Date(),
        status: 'PROCESSING'
    });

    console.log('Parsed file:', sourceFileName);
    console.log('Rows parsed:', rows.length);
    console.log('First row:', rows[0]);

    if (rows.length > 0) {
        console.log('Row keys:', Object.keys(rows[0]));
    }

    totalRecords += rows.length;

    for (const row of rows) {
        const startTime = Date.now();
        let totalTimeMs = 0;

        const ppeddUserId =
            row['PPEDD User ID'] != null ? String(row['PPEDD User ID']).trim() : '';
        const leadReviewerUserId =
            row['LEAD Reviewer User ID'] != null ? String(row['LEAD Reviewer User ID']).trim() : '';
        const comments =
            row['Comments'] != null ? String(row['Comments']).trim() : '';

        try {
            //Step 1: Check active/inactive status
            const isActive = await sfApi.isUserActive(ppeddUserId);

            if (!isActive) {
                totalTimeMs = Date.now() - startTime;

                await INSERT.into(ProcessLog).entries({
                    ID: cds.utils.uuid(),
                    ppeddUserId,
                    leadReviewerUserId,
                    comments,
                    status: 'FAILED',
                    errorMessage: 'This ID is inactive, skipping the post/upsert',
                    processingTimeMs: totalTimeMs,
                    processedTime: new Date()
                });

                console.log(`Skipping inactive user: ${ppeddUserId}`);
                failed++;
                continue;
            }

            //Step 2: Always fetch latest form from SF (no cache)
            const ids = await sfApi.getFormIds(ppeddUserId);

            console.log('Using formDataId:', ids.formDataId);
            console.log('Using formContentId:', ids.formContentId);
            console.log('ppeddUserId:', ppeddUserId);

            const payload = {
                "__metadata": {
                    "uri": `FormPMReviewContentDetail(formContentId=${ids.formContentId}L,formDataId=${ids.formDataId}L)`,
                    "type": "SFOData.FormPMReviewContentDetail"
                },
                "competencySections": [
                    {
                        "__metadata": {
                            "uri": `FormCompetencySection(formContentId=${ids.formContentId}L,formDataId=${ids.formDataId}L,sectionIndex=3)`,
                            "type": "SFOData.FormCompetencySection"
                        },
                        "selfRatingComment": {
                            "__metadata": {
                                "uri": `FormUserRatingComment(formContentId=${ids.formContentId}L,formDataId=${ids.formDataId}L,itemId=-1L,ratingType='na',sectionIndex=3,userId='SFAPI')`,
                                "type": "SFOData.FormUserRatingComment"
                            },
                            "sectionIndex": 3,
                            "itemId": "-1",
                            "formContentId": `${ids.formContentId}`,
                            "ratingType": "na",
                            "formDataId": `${ids.formDataId}`,
                            "userId": "SFAPI",
                            "commentKey": "wf_sect_3_sc_SFAPI_c",
                            "comment": comments
                        }
                    }
                ]
            };

            await sfApi.upsert(payload);

            totalTimeMs = Date.now() - startTime;

            console.log(`Processing time for Employee ${ppeddUserId}: ${totalTimeMs} ms`);

            await INSERT.into(ProcessLog).entries({
                ID: cds.utils.uuid(),
                ppeddUserId,
                leadReviewerUserId,
                comments,
                status: 'SUCCESS',
                processingTimeMs: totalTimeMs,
                processedTime: new Date()
            });

            success++;

        } catch (err) {
            totalTimeMs = Date.now() - startTime;

            await INSERT.into(ProcessLog).entries({
                ID: cds.utils.uuid(),
                ppeddUserId,
                leadReviewerUserId,
                comments,
                status: 'FAILED',
                errorMessage: err.message,
                processingTimeMs: totalTimeMs,
                processedTime: new Date()
            });

            failed++;
        }
    }

    await UPDATE(FileMaster)
        .set({ status: 'DONE' })
        .where({ fileName: sourceFileName });

    return {
        totalRecords,
        success,
        failed
    };
}

// Existing SFTP-based processing
async function processFiles() {
    const files = await sftpReader.getFiles();

    let totalRecords = 0;
    let success = 0;
    let failed = 0;

    for (const file of files) {
        const rows = excelParser.parse(file);
        const result = await processRows(rows, file);

        totalRecords += result.totalRecords;
        success += result.success;
        failed += result.failed;
    }

    return {
        totalRecords,
        success,
        failed
    };
}

// UI-upload-based processing
async function processUploadedFile(uploadedFilePath, originalName) {
    const rows = excelParser.parse(uploadedFilePath);
    return await processRows(rows, originalName);
}

module.exports = {
    processFiles,
    processUploadedFile
};
