const cds = require('@sap/cds');

let sfService;

// Get Destination Connection (reusable)
async function getSFService() {
    if (!sfService) {
        sfService = await cds.connect.to('SFSF'); // Destination name in BTP
    }
    return sfService;
}

// Small delay helper for retry
function sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

// Check whether user is active in SuccessFactors
async function isUserActive(userId) {
    const sf = await getSFService();

    const query = `/odata/v2/User('${userId}')?$select=userId,status`;

    const res = await sf.send({
        method: 'GET',
        path: query
    });

    const status = res?.d?.status;

    console.log(`User status for ${userId}:`, status);

    return status === 't';
}

// Get Form IDs (formDataId, formContentId)
async function getFormIds(employeeId) {
    const sf = await getSFService();

    const templateTitlePrefix = process.env.FORM_TITLE_PREFIX;

    if (!templateTitlePrefix) {
        throw new Error('Missing required environment variable: FORM_TITLE_PREFIX');
    }

    // STEP 1: Fetch forms for employee
    const filter = `formSubjectId eq '${employeeId}'`;

    const query =
        `/odata/v2/FormHeader?$filter=${encodeURIComponent(filter)}` +
        `&$select=formDataId,formSubjectId,formTitle`;

    const res = await sf.send({
        method: 'GET',
        path: query
    });

    console.log("\n===== DEBUG: Forms fetched for Employee =====");
    console.log("EmployeeID:", employeeId);
    console.log("Applied Filter:", filter);

    const allForms = res?.d?.results || [];

    if (!allForms.length) {
        throw new Error(`No form found for Employee ${employeeId}`);
    }

    allForms.forEach((f, index) => {
        console.log(`Form ${index + 1}:`, {
            formDataId: f.formDataId,
            formSubjectId: f.formSubjectId,
            formTitle: f.formTitle
        });
    });

    // STEP 2: Filter only FY** PPEDD year-end finalization forms
    const normalize = value =>
        String(value || '')
            .replace(/\s+/g, ' ')
            .trim()
            .toLowerCase();

    const targetPrefix = normalize(templateTitlePrefix);

    const matchingForms = allForms.filter(f => {
        const title = normalize(f.formTitle);
        const subjectId = String(f.formSubjectId || '').trim();

        return (
            subjectId === String(employeeId).trim() &&
            title.startsWith(targetPrefix)
        );
    });

    console.log("\n===== DEBUG: Matching FY** PPEDD Forms =====");

    if (!matchingForms.length) {
        throw new Error(
            `No matching form found for Employee ${employeeId} with title prefix: ${templateTitlePrefix}`
        );
    }

    matchingForms.forEach((f, index) => {
        console.log(`Matching Form ${index + 1}:`, {
            formDataId: f.formDataId,
            formSubjectId: f.formSubjectId,
            formTitle: f.formTitle
        });
    });

    console.log("============================================\n");

    // STEP 3: If multiple matching forms exist, pick latest by formDataId
    const sortedForms = matchingForms.sort((a, b) => {
        return Number(b.formDataId) - Number(a.formDataId);
    });

    const selectedForm = sortedForms[0];

    console.log("Selected formDataId:", selectedForm.formDataId);
    console.log("Selected formSubjectId:", selectedForm.formSubjectId);
    console.log("Selected formTitle:", selectedForm.formTitle);

    // STEP 4: fetch formContentId using expand
    const detailQuery =
        `/odata/v2/FormHeader(${selectedForm.formDataId}L)?$expand=formLastContent`;

    const detailRes = await sf.send({
        method: 'GET',
        path: detailQuery
    });

    const formContentId = detailRes?.d?.formLastContent?.formContentId;

    console.log("Fetched formContentId:", formContentId);

    if (!formContentId) {
        throw new Error(
            `No formContentId found for formDataId ${selectedForm.formDataId}`
        );
    }

    return {
        formDataId: selectedForm.formDataId,
        formContentId: formContentId
    };
}

// Internal single upsert attempt
async function executeUpsert(payload) {
    const sf = await getSFService();

    return await sf.send({
        method: 'POST',
        path: '/odata/v2/upsert',
        data: payload
    });
}

// UPSERT feedback comment with retry once
async function upsert(payload) {
    try {
        console.log("\n===== DEBUG: UPSERT PAYLOAD =====");
        console.log(JSON.stringify(payload, null, 2));
        console.log("=================================\n");

        // First attempt
        try {
            const res = await executeUpsert(payload);
            console.log("UPSERT SUCCESS");
            return res;
        } catch (firstError) {
            console.error(
                "UPSERT ERROR ON FIRST ATTEMPT:",
                firstError?.response?.data || firstError.message
            );

            console.log("Retrying UPSERT once after 5 seconds...");

            await sleep(5000);

            // Retry once
            try {
                const retryRes = await executeUpsert(payload);
                console.log("UPSERT SUCCESS ON RETRY");
                return retryRes;
            } catch (retryError) {
                console.error(
                    "UPSERT ERROR ON RETRY:",
                    retryError?.response?.data || retryError.message
                );

                throw retryError;
            }
        }

    } catch (error) {
        throw new Error(
            error?.response?.data?.error?.message?.value ||
            error?.message ||
            'Upsert failed'
        );
    }
}

module.exports = { getFormIds, upsert, isUserActive };