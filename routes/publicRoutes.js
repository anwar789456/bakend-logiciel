// Routes that work without logging in. Everything else requires a token.
const express = require('express');
const { getBannerAdvertisement } = require('../controllers/bannerAdvertisementController');
const { getLogo } = require('../controllers/devisController');

const router = express.Router();

// Shown on the public website
router.get('/admin/api/logiciel/get-banner-advertisement', getBannerAdvertisement);

// Loaded by <img> tags, which cannot send a token
router.get('/admin/api/logiciel/logo/:logoName', getLogo);
router.get('/admin/api/logiciel/facture/logo/:logoName', getLogo);
router.get('/admin/api/logiciel/bonlivraison/logo/:logoName', getLogo);
router.get('/admin/api/logiciel/recupaiement/logo/:logoName', getLogo);

module.exports = router;
