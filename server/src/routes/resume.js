const express = require("express");
const { protect, requirePermission } = require("../middleware/auth.js");
const { PERMISSIONS } = require("../config/rbac.js");
const multer=require("multer");
const { analyzeResume } = require("../controllers/resumecontroller.js");
const router = express.Router();

const upload=multer({
    storage:multer.memoryStorage(),
    limits:{fileSize:5*1024*1024}, // 5MB limit
    fileFilter:(req,file,cb)=>{
        const allowedTypes=["application/pdf","text/plain","application/msword","application/vnd.openxmlformats-officedocument.wordprocessingml.document"];
        if(allowedTypes.includes(file.mimetype)){
            cb(null,true);
        }else{
            cb(new Error("Invalid file type"),false);
        }
    }
});
router.post(
    "/analyze",
    protect,
    requirePermission(PERMISSIONS.RESUME_ANALYZE),
    upload.single("resume"),
    analyzeResume,
);

module.exports = router;