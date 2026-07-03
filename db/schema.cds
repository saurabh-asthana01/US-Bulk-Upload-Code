namespace sf.feedback;

entity FileMaster {
    key ID           : UUID;
    fileName         : String(255);
    uploadTime       : Timestamp;
    status           : String(20);  //NEW, PROCESSING, DONE, FAILED
}

entity ProcessLog {
    key ID           : UUID;
    file             : Association to FileMaster;
    ppeddUserId       : String(50);
    leadReviewerUserId       : String(50);
    comments          : LargeString;
    status           : String(20);  // SUCCESS, FAILED
    errorMessage     : LargeString;
    processedTime    : Timestamp;
    processingTimeMs : Integer;   
}

