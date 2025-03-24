const PrivacyPolicy = require("../models/privacyAndPolicyModel");

const getPrivacyPolicy = async (req, res) => {
    try {
        const privacy = await PrivacyPolicy.findOne({});
        if (!privacy) {
            return res
                .status(404)
                .json({ message: " No Privacy Policy found!", status: false });
        }
        return res.status(200).json({ privacyPolicy, status: true });
    } catch (error) {
        return res
            .status(500)
            .json({ message: `server error ${error.message}`, status: false });
    }
};
 
const editPrivacyPolicy = async (req, res) => {
    try {
        const { content } = req.body;
        const privacy = await privacyPolicy.findOne({});
 
        if (!privacy) {
            return res
                .status(404)
                .json({ message: " No Privacy Policy detail found!", status: false });
        }
 
        if (content) privacy.content = content;
 
        const updatedPrivacy = await privacy.save();
        return res.status(200).json({
            updatedPrivacy,
            message: "Successfully updated ",
            success: true,
        });
    } catch (error) {
        return res
            .status(500)
            .json({ message: `server error ${error.message}`, success: false });
    }
};
module.exports = { getPrivacyPolicy, editPrivacyPolicy };