const express = require("express");
const path = require("path");
const multer = require("multer");
const {
  addProduct,
  getAllProducts,
  getProductById,
  updateProduct,
  deleteProduct,
  getTopProducts,
  getNewProducts,
  filterProducts,
  addProductReview,
   getProducts,
} = require("../controllers/productController.js");

const { authenticate } = require("../middlewares/authMiddleware");
const checkId = require("../middlewares/checkid.js");

const router = express.Router();

// ✅ Setup multer storage + filter
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, "uploads/"),
  filename: (req, file, cb) => {
    const extname = path.extname(file.originalname);
    cb(null, `${file.fieldname}-${Date.now()}${extname}`);
  },
});
const fileFilter = (req, file, cb) => {
  const filetypes = /jpe?g|png|webp/;
  const mimetypes = /image\/jpe?g|image\/png|image\/webp/;

  const extname = path.extname(file.originalname).toLowerCase();
  const mimetype = file.mimetype;

  if (filetypes.test(extname) && mimetypes.test(mimetype)) {
    cb(null, true);
  } else {
    cb(new Error("Images only!"), false);
  }
};

const upload = multer({ storage, fileFilter });

// ✅ COMBINED ROUTE: Add product + upload image
router.post(
  '/',
  authenticate,
  upload.single('image'), // 👈 use multer for image upload!
  addProduct
);

// ✅ Other routes stay same:
router.get('/all', getAllProducts);

router.put(
  '/:id',
  authenticate,
  checkId,
  upload.single('image'), // optional image update
  updateProduct
);

router.delete(
  '/:id',
  authenticate,
  checkId,
  deleteProduct
);
router.get('/products', getProducts);
router.get('/top', getTopProducts);
router.get('/new', getNewProducts);
router.get('/:id', getProductById);
router.put('/:id', authenticate, updateProduct);
router.post('/filter', filterProducts);
router.post('/:id/review',authenticate, addProductReview);
module.exports = router;
