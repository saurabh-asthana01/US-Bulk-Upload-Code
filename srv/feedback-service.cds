using sf.feedback from '../db/schema';

service feedbackService {

    entity FileMaster  as projection on feedback.FileMaster;
    entity ProcessLog  as projection on feedback.ProcessLog;

    
    type ProcessingResponse {
        message      : String;
        totalRecords : Integer;
        success      : Integer;
        failed       : Integer;
    }

    //@requires: 'TriggerProcessingRole'
    action triggerProcessing() returns ProcessingResponse;

    action uploadFile() returns ProcessingResponse;
}
