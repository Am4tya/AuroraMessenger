const multer = require("multer");
const cloudinary = require("cloudinary").v2;
const dotenv = require("dotenv");
dotenv.config();
const fs = require("fs");

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

const uploadFileToCloudinary = (file) => {
  const isVideoOrAudio =
    file.mimetype.startsWith("video") || file.mimetype.startsWith("audio");
  const isImage = file.mimetype.startsWith("image");

  const options = {
    resource_type: isVideoOrAudio ? "video" : isImage ? "image" : "raw",
    use_filename: true,
    unique_filename: true,
  };

  return new Promise((resolve, reject) => {
    const uploader = file.mimetype.startsWith("video")
      ? cloudinary.uploader.upload_large
      : cloudinary.uploader.upload;
    uploader(file.path, options, (error, result) => {
      fs.unlink(file.path, () => {});
      if (error) {
        return reject(error);
      }
      resolve(result);
    });
  });
};

const multerMiddleware = multer({ dest: "uploads/" }).single("media");

module.exports = {
  uploadFileToCloudinary,
  multerMiddleware,
};
