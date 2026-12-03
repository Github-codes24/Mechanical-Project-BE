const express = require('express')
const { getAllReviewsByProductId, createOrUpdateReview, deleteReviewByUserId, createReview, updateReview } = require('../../controllers/customer/productReview.controller')


const productReviewRouter = express.Router()
const { applyCustomerIdentityLock } = require('../../middleware/customerAuth.middleware')
applyCustomerIdentityLock(productReviewRouter)

productReviewRouter.post('/addReview',createReview)
productReviewRouter.put('/updateReview/:id',updateReview)
productReviewRouter.get('/getReviews/:productId',getAllReviewsByProductId)
productReviewRouter.delete('/deleteReview/:productId/:userId',deleteReviewByUserId)    
 

module.exports = productReviewRouter