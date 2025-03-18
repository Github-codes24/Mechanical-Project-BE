const express = require('express')
const { getAllReviewsByProductId, createOrUpdateReview, deleteReviewByUserId } = require('../controllers/productReviewController')


const productReviewRouter = express.Router()

productReviewRouter.post('/addReview',createOrUpdateReview)
productReviewRouter.get('/getReviews',getAllReviewsByProductId)
productReviewRouter.delete('/deleteReview/:productId/:userId',deleteReviewByUserId)    
 

module.exports = productReviewRouter