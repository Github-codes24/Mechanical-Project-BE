const express = require('express');
const cors = require('cors');
const mongoDbConnection = require('./config/mongodbConnection');
// Common Routes
const { userProductRouter, adminProductRouter } = require('./routes/common/product.route');
const { userAboutUsRouter, adminAboutUsRouter } = require('./routes/common/aboutUs.route');
const { userNotificationRouter, adminNotificationRouter } = require('./routes/common/notification.route');
const { adminBannerRouter, userBannerRouter } = require('./routes/common/banner.route');
const { adminPrivacyPolicyRouter, userPrivacyPolicyRouter } = require('./routes/common/privacyAndPolicy.route');
const { userTermsAndConditionsRouter, adminTermsAndConditionsRouter } = require('./routes/common/termsAndConditions.route');
const { userReferAndEarnPolicyRouter, adminReferAndEarnPolicyRouter } = require('./routes/common/referAndEarnPolicy.route');
const { adminOrderRouter, userOrderRouter } = require('./routes/common/order.route');

// Customer Routes
const productReviewRouter = require('./routes/customer/productReview.route');
const { userRouter, adminUserRouter } = require('./routes/customer/customer.route');
const cartRouter = require('./routes/customer/cart.route');
const { adminRedeemedRouter, referralRouter } = require('./routes/customer/referral.route');
const paymentRouter = require('./routes/customer/payment.route');
const { publicCatalogRouter } = require('./routes/common/catalog.route');

// Admin Routes
const adminRouter = require('./routes/admin/admin.route');
const refferalPointsRouter = require('./routes/admin/referralPoints.route');
const { adminNotificationsRouter } = require('./routes/admin/adminNotification.route');
const supplierRouter = require('./routes/admin/supplier.route');
const customerCategoryRouter = require('./routes/admin/customerCategory.route');
const customerBrandRouter = require('./routes/admin/customerBrand.route');
const customerSubCategoryRouter = require('./routes/admin/customerSubCategory.route');
const supplierCategoryRouter = require('./routes/admin/supplierCategory.route');
const supplierOrderRouter = require('./routes/admin/supplierOrder.route');
const salesExecutiveRouter = require('./routes/admin/salesExecutive.route');
const inventoryRouter = require('./routes/admin/inventory.route');
const financialYearRouter = require('./routes/admin/financialYear.route');

// Sales Routes
const salesAuthRouter = require('./routes/sales/salesAuth.route');
const salesAccountRouter = require('./routes/sales/salesAccount.route');
const salesDashboardRouter = require('./routes/sales/salesDashboard.route');
const salesCustomerRouter = require('./routes/sales/salesCustomer.route');
const salesOrderRouter = require('./routes/sales/salesOrder.route');
const salesPaymentRouter = require('./routes/sales/salesPayment.route');
const salesAttendanceRouter = require('./routes/sales/salesAttendance.route');
const salesTrackingRouter = require('./routes/sales/salesTracking.route');
const salesVisitRouter = require('./routes/sales/salesVisit.route');
const adminSalesOrderRouter = require('./routes/admin/adminSalesOrder.route');
const adminSalesTrackingRouter = require('./routes/admin/adminSalesTracking.route');
const { initAutoCheckoutCron } = require('./cron/autoCheckout.cron');
const adminBackupRouter = require('./routes/admin/adminBackup.route');
const { initMonthlyBackupCron } = require('./cron/monthlyBackup.cron');
const companyInvoiceConfigRouter = require('./routes/admin/companyInvoiceConfig.route');
const { verifyCustomerToken } = require('./middleware/customerAuth.middleware');

const http = require("http");
const { socketHandler } = require('./utils/socketHandler');
 
require('dotenv').config();
// require("./utils/cleanup")

const app = express();

const server = http.createServer(app);
const io =require("socket.io")(server,{
  cors:{
    origin: '*', optionsSuccessStatus: 200
  }
});
socketHandler(io)

app.use(cors({ origin: '*', optionsSuccessStatus: 200 }));


app.use(express.json());
app.use(express.urlencoded({extended: true}));
mongoDbConnection();
 
app.get('/', (req,res)=>{
    res.send(`
    <html>
      <head><title>Mechanical-App Project BE</title></head>
      <body>
        <h1>Welcome to Mechanical-App Project</h1>
      </body>
    </html>
  `);
})
app.get('/health', (req, res) => {
  res.status(200).json({ status: 'ok', uptime: process.uptime() });
});
app.use('/api/user', userRouter);
app.use('/api/user/products', verifyCustomerToken, userProductRouter);
app.use('/api/user/productReview', verifyCustomerToken, productReviewRouter);
app.use('/api/user/aboutUs', verifyCustomerToken, userAboutUsRouter);
app.use('/api/user/notification', verifyCustomerToken, userNotificationRouter);
app.use('/api/user/banner', verifyCustomerToken, userBannerRouter);
app.use('/api/user/privacyAndPolicy', verifyCustomerToken, userPrivacyPolicyRouter);
app.use('/api/user/termsAndConditions', verifyCustomerToken, userTermsAndConditionsRouter);
app.use('/api/user/referAndEarnPolicy', verifyCustomerToken, userReferAndEarnPolicyRouter);
app.use('/api/user/cart', verifyCustomerToken, cartRouter);
app.use('/api/user/orders', verifyCustomerToken, userOrderRouter);
app.use('/api/user/referAndEarn', verifyCustomerToken, referralRouter);
app.use('/api/user/payment', verifyCustomerToken, paymentRouter);
app.use('/api/user/paymnet', verifyCustomerToken, paymentRouter);

app.use('/api/admin',adminRouter);
app.use('/api/admin/users',adminUserRouter);
app.use('/api/admin/products',adminProductRouter);
app.use('/api/admin/banner',adminBannerRouter);
app.use('/api/admin/aboutUs',adminAboutUsRouter);
app.use('/api/admin/notification',adminNotificationRouter)
app.use('/api/admin/privacyAndPolicy',adminPrivacyPolicyRouter)
app.use('/api/admin/termsAndConditions',adminTermsAndConditionsRouter)
app.use('/api/admin/referAndEarnPolicy', adminReferAndEarnPolicyRouter)
app.use('/api/admin/referAndEarn', adminRedeemedRouter)
app.use('/api/admin/orders', adminOrderRouter)
app.use('/api/admin/refferalPoints', refferalPointsRouter)
app.use('/api/admin/notifications',adminNotificationsRouter)
app.use('/api/admin/supplier',supplierRouter);

app.use('/api/admin/customerCategory',customerCategoryRouter);
app.use('/api/user/categories', verifyCustomerToken, customerCategoryRouter);
app.use('/api/admin/customerBrand', customerBrandRouter);
app.use('/api/user/brands', verifyCustomerToken, customerBrandRouter);
app.use('/api/admin/customerSubCategory', customerSubCategoryRouter);
app.use('/api/user/subCategories', verifyCustomerToken, customerSubCategoryRouter);
app.use('/api/admin/supplierCategory',supplierCategoryRouter);

// Public Catalog Routes
app.use('/api/public/catalog', publicCatalogRouter);
app.use('/api/public', publicCatalogRouter);
app.use('/api/catalog', publicCatalogRouter);
app.use('/api/user/catalog', verifyCustomerToken, publicCatalogRouter);

app.use('/api/admin/supplierOrder',supplierOrderRouter);
app.use('/api/admin/salesExecutive', salesExecutiveRouter);
app.use('/api/admin/sales-orders', adminSalesOrderRouter);
app.use('/api/admin/orders/sales-orders', adminSalesOrderRouter);
app.use('/api/admin/inventory', inventoryRouter);
app.use('/api/admin/financial-year', financialYearRouter);
app.use('/api/sales/executive', salesExecutiveRouter);
app.use('/api/sales/auth', salesAuthRouter);
app.use('/api/sales/account', salesAccountRouter);
app.use('/api/sales/dashboard', salesDashboardRouter);
app.use('/api/sales/customers', salesCustomerRouter);
app.use('/api/sales/orders', salesOrderRouter);
app.use('/api/sales/payments', salesPaymentRouter);
app.use('/api/sales/attendance', salesAttendanceRouter);
app.use('/api/sales/tracking', salesTrackingRouter);
app.use('/api/sales/visits', salesVisitRouter);

// Admin Sales Live Tracking Routes
app.use('/api/admin/salesExecutive/tracking', adminSalesTrackingRouter);
app.use('/api/admin/sales-tracking', adminSalesTrackingRouter);

// Admin Database Backup Routes
app.use('/api/admin/backup', adminBackupRouter);

// Company Invoice Configuration & Billing Profile Routes
app.use('/api/admin/company-invoice-config', companyInvoiceConfigRouter);
app.use('/api/common/company-invoice-config', companyInvoiceConfigRouter);

if (process.env.NODE_ENV !== 'test') {
  // Initialize 11:59 PM IST Midnight Auto-Checkout
  initAutoCheckoutCron();
  // Initialize End-of-Month Automated Database Backup
  initMonthlyBackupCron();

  server.listen(process.env.PORT || 8000, () => {
    console.log(`server started at port ${process.env.PORT ? process.env.PORT : '8000'}`);
  });
}

module.exports = { app, server };


