const express = require("express");
const mongoose = require("mongoose");
const User = require("../Models/User");
const Cart = require("../Models/Cart");

const router = express.Router();

// GET all users (Admin only)
router.get("/", async (req, res) => {
    try {
        const users = await User.find({})
            .select("-password")
            .sort({ createdAt: -1 });

        res.status(200).json(users);
    } catch (error) {
        console.error("Fetch users error:", error);
        res.status(500).json({
            message: "Unable to fetch users",
            error: error.message
        });
    }
});

// UPDATE user role (Admin only)
router.put("/:id/role", async (req, res) => {
    try {
        const { id } = req.params;
        const { role } = req.body;

        if (!["student", "admin"].includes(role)) {
            return res.status(400).json({
                message: "Role must be either 'student' or 'admin'"
            });
        }

        const user = await User.findByIdAndUpdate(
            id,
            { role },
            { new: true }
        ).select("-password");

        if (!user) {
            return res.status(404).json({
                message: "User not found"
            });
        }

        res.status(200).json({
            message: `User role updated to ${role}`,
            user
        });
    } catch (error) {
        console.error("Update role error:", error);
        res.status(500).json({
            message: "Unable to update user role",
            error: error.message
        });
    }
});

// UPDATE user profile details
router.put("/:id/profile", async (req, res) => {
    try {
        const { id } = req.params;

        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({
                message: "Invalid user ID"
            });
        }

        const { name, email, phone, college, course, semester } = req.body;
        const normalizedName = typeof name === "string" ? name.trim() : "";
        const normalizedEmail = typeof email === "string" ? email.trim().toLowerCase() : "";

        if (!normalizedName || !normalizedEmail) {
            return res.status(400).json({
                message: "Name and email are required"
            });
        }

        const existingWithEmail = await User.findOne({
            email: normalizedEmail,
            _id: { $ne: id }
        });

        if (existingWithEmail) {
            return res.status(409).json({
                message: "This email is already used by another account"
            });
        }

        const updatedUser = await User.findByIdAndUpdate(
            id,
            {
                name: normalizedName,
                email: normalizedEmail,
                phone: typeof phone === "string" ? phone.trim() : "",
                college: typeof college === "string" ? college.trim() : "",
                course: typeof course === "string" ? course.trim() : "",
                semester: typeof semester === "string" ? semester.trim() : ""
            },
            { new: true, runValidators: true }
        ).select("-password");

        if (!updatedUser) {
            return res.status(404).json({
                message: "User not found"
            });
        }

        res.status(200).json({
            message: "Profile updated successfully",
            user: {
                id: updatedUser._id,
                name: updatedUser.name,
                usn: updatedUser.usn,
                email: updatedUser.email,
                role: updatedUser.role,
                phone: updatedUser.phone,
                college: updatedUser.college,
                course: updatedUser.course,
                semester: updatedUser.semester,
                year: updatedUser.year,
                dateOfBirth: updatedUser.dateOfBirth
            }
        });
    } catch (error) {
        console.error("Update profile error:", error);
        res.status(500).json({
            message: "Unable to update profile",
            error: error.message
        });
    }
});

// DELETE user (Admin only)
router.delete("/:id", async (req, res) => {
    try {
        const { id } = req.params;

        const user = await User.findById(id);

        if (!user) {
            return res.status(404).json({
                message: "User not found"
            });
        }

        // Prevent deleting the main system admin
        if (user.email === "admin@studentmart.com") {
            return res.status(403).json({
                message: "Cannot delete the default system administrator account"
            });
        }

        await User.findByIdAndDelete(id);

        // Also clean up user's cart
        try {
            await Cart.findOneAndDelete({ user: id });
        } catch (cartErr) {
            console.error("User cart cleanup error:", cartErr);
        }

        res.status(200).json({
            message: `User ${user.name} (${user.email}) deleted successfully`,
            deletedId: id
        });
    } catch (error) {
        console.error("Delete user error:", error);
        res.status(500).json({
            message: "Unable to delete user",
            error: error.message
        });
    }
});

module.exports = router;