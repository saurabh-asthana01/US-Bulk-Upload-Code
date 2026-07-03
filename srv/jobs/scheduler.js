const cron = require('node-cron');
const { runFullJob } = require('../utils/jobRunner');

console.log('Cron scheduler initialized - running every hour at minute 0');

// run every hour  (e.g., 1:00, 2:00, 3:00, etc.)
cron.schedule('0 * * * *', async () => {
    console.log('Running scheduled feedback processing job...');

    try {
        const result = await runFullJob();
        console.log('Scheduled job completed successfully:', result);
    } catch (error) {
        console.error('Scheduled job failed:', error.message);
    }
});