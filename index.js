const express = require('express');
const cors = require('cors');
const mongoDbConnection = require('./config/mongodbConnection');
const { userProductRouter, adminProductRouter } = require('./routers/productRouter');
const productReviewRouter = require('./routers/productReviewRouter');
const bannerRouter = require('./routers/bannerRouter');
const userRouter = require('./routers/userRouter');
const adminRouter = require('./routers/adminRouter');
const { userAboutUsRouter, adminAboutUsRouter } = require('./routers/aboutUsRouter');
const http = require("http");
const { socketHandler } = require('./utils/socketHandler');
const { userNotificationRouter, adminNotificationRouter } = require('./routers/notificationRouter');
require('dotenv').config();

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
app.use('/api/user',userRouter);
app.use('/api/user/products',userProductRouter);
app.use('/api/user/productReview',productReviewRouter);
app.use('/api/user/aboutUs',userAboutUsRouter);
app.use('/api/user/notification',userNotificationRouter)
app.use('/api/admin',adminRouter);
app.use('/api/admin/products',adminProductRouter);
app.use('/api/admin/banner',bannerRouter);
app.use('/api/admin/aboutUs',adminAboutUsRouter);
app.use('/api/admin/notification',adminNotificationRouter)




server.listen(process.env.PORT || 8000, ()=>{
    console.log(`server started at port ${process.env.PORT?process.env.PORT:'8000'}`);
})
