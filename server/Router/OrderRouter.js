const express = require("express");
const mongoose = require("mongoose");

const router = express.Router();

const Order = require("../Models/Orders");
const Cart = require("../Models/Cart");
const Product = require("../Models/Product");
const User = require("../Models/User");

// Middleware: Get user info from request header
const authUser = async (req, res, next) => {
    const userId = req.headers["x-user-id"];

    if (!userId || !mongoose.Types.ObjectId.isValid(userId)) {
        return res.status(401).json({
            message: "Authentication required. Please login."
        });
    }

    try {
        const user = await User.findById(userId);
        if (!user) {
            return res.status(401).json({
                message: "User account not found."
            });
        }
        req.userId = userId;
        req.user = user;
        next();
    } catch (error) {
        return res.status(500).json({
            message: "Authentication error",
            error: error.message
        });
    }
};

// Generate human-friendly order ID
const generateOrderId = () => {
    const timestamp = Date.now().toString().slice(-5);
    const random = Math.floor(1000 + Math.random() * 9000);
    return `SM-${timestamp}${random}`;
};

// Aggregate quantities per product ID
const aggregateItemQuantities = (items = []) => {
    const grouped = new Map();
    for (const item of items) {
        const rawId = item.product?._id || item.product || item._id;
        const productId = rawId ? String(rawId) : "";
        const qty = Number(item.quantity || 0);
        if (!productId || !Number.isInteger(qty) || qty < 1) {
            return { error: "Invalid product or quantity in order items." };
        }
        const prev = grouped.get(productId) || {
            productId,
            qty: 0,
            name: item.product?.name || item.name || "Product Item"
        };
        prev.qty += qty;
        grouped.set(productId, prev);
    }
    return { entries: Array.from(grouped.values()) };
};

// Atomically deduct or restore product stock for an order's items
const adjustStockForItems = async (items, mode) => {
    const { error, entries } = aggregateItemQuantities(items);
    if (error) {
        return { ok: false, status: 400, message: error };
    }

    if (mode === "restore") {
        for (const entry of entries) {
            if (mongoose.Types.ObjectId.isValid(entry.productId)) {
                await Product.findByIdAndUpdate(entry.productId, {
                    $inc: { stock: entry.qty }
                });
            }
        }
        return { ok: true };
    }

    const deducted = [];
    for (const entry of entries) {
        if (!mongoose.Types.ObjectId.isValid(entry.productId)) {
            await rollbackDeductions(deducted);
            return {
                ok: false,
                status: 400,
                message: `Invalid product reference for ${entry.name}.`
            };
        }

        const updated = await Product.findOneAndUpdate(
            { _id: entry.productId, stock: { $gte: entry.qty } },
            { $inc: { stock: -entry.qty } },
            { new: true }
        );

        if (!updated) {
            await rollbackDeductions(deducted);
            const existing = await Product.findById(entry.productId).select("name stock");
            if (!existing) {
                return {
                    ok: false,
                    status: 404,
                    message: `Product "${entry.name}" is no longer available.`
                };
            }
            return {
                ok: false,
                status: 400,
                message: `Insufficient stock for "${existing.name}". Only ${existing.stock} left.`
            };
        }

        deducted.push(entry);
    }

    return { ok: true };
};

const rollbackDeductions = async (deducted) => {
    for (const entry of deducted) {
        await Product.findByIdAndUpdate(entry.productId, {
            $inc: { stock: entry.qty }
        });
    }
};

// POST: Place a new order
router.post("/", authUser, async (req, res) => {
    try {
        const { items, shippingAddress, paymentMethod } = req.body;

        if (!items || !Array.isArray(items) || items.length === 0) {
            return res.status(400).json({
                message: "Cannot place an order with an empty cart."
            });
        }

        // Validate shipping address
        if (!shippingAddress) {
            return res.status(400).json({
                message: "Delivery address details are required."
            });
        }

        const { fullName, phone, address, city, postalCode, latitude, longitude } = shippingAddress;
        if (!fullName || !phone || !address || !city || !postalCode) {
            return res.status(400).json({
                message: "Please fill in all delivery address fields (Name, Phone, Address, City, Postal Code)."
            });
        }

        // Validate payment method
        const validMethods = ["COD", "UPI", "CARD"];
        const selectedMethod = (paymentMethod || "COD").toUpperCase();
        if (!validMethods.includes(selectedMethod)) {
            return res.status(400).json({
                message: "Invalid payment method selected."
            });
        }

        // Verify products from DB and build authoritative order items
        const sanitizedItems = [];
        for (const item of items) {
            const productId = item.product?._id || item.product || item._id;
            const qty = Number(item.quantity || 0);

            if (!mongoose.Types.ObjectId.isValid(productId) || !Number.isInteger(qty) || qty < 1) {
                return res.status(400).json({
                    message: "Invalid product or quantity in cart."
                });
            }

            const dbProduct = await Product.findById(productId);
            if (!dbProduct) {
                return res.status(404).json({
                    message: `Product "${item.product?.name || item.name || "Item"}" was not found.`
                });
            }

            sanitizedItems.push({
                product: dbProduct._id,
                name: dbProduct.name,
                price: Number(dbProduct.price),
                quantity: qty,
                image: dbProduct.image || ""
            });
        }

        // Atomically check and deduct stock for all items
        const stockResult = await adjustStockForItems(sanitizedItems, "deduct");
        if (!stockResult.ok) {
            return res.status(stockResult.status).json({
                message: stockResult.message
            });
        }

        const calculatedTotal = sanitizedItems.reduce(
            (acc, it) => acc + it.price * it.quantity,
            0
        );

        const orderId = generateOrderId();

        const newOrder = new Order({
            orderId,
            user: req.userId,
            items: sanitizedItems,
            totalAmount: calculatedTotal,
            shippingAddress: {
                fullName: fullName.trim(),
                phone: phone.trim(),
                address: address.trim(),
                city: city.trim(),
                postalCode: postalCode.trim(),
                ...(typeof latitude === "number" && typeof longitude === "number"
                    ? { latitude, longitude }
                    : {})
            },
            paymentMethod: selectedMethod,
            paymentStatus: selectedMethod === "COD" ? "Pending" : "Completed",
            orderStatus: "Placed",
            stockDeducted: true
        });

        try {
            await newOrder.save();
        } catch (saveError) {
            await adjustStockForItems(sanitizedItems, "restore");
            throw saveError;
        }

        // Automatically empty the user's cart in DB
        await Cart.findOneAndUpdate(
            { user: req.userId },
            { $set: { items: [] } }
        );

        res.status(201).json({
            success: true,
            message: "Order placed successfully!",
            order: newOrder
        });
    } catch (error) {
        console.error("Order creation failed:", error);
        res.status(500).json({
            message: "Failed to place order.",
            error: error.message
        });
    }
});

// GET: Fetch orders (Student gets own orders; Admin gets all orders)
router.get("/", authUser, async (req, res) => {
    try {
        const isAdmin = req.user.role === "admin";
        let query = {};

        if (!isAdmin) {
            query.user = req.userId;
        }

        const orders = await Order.find(query)
            .populate("user", "name email usn phone")
            .sort({ createdAt: -1 });

        res.status(200).json({
            success: true,
            orders
        });
    } catch (error) {
        console.error("Fetch orders failed:", error);
        res.status(500).json({
            message: "Failed to retrieve orders.",
            error: error.message
        });
    }
});

// GET: Fetch single order by ID
router.get("/:id", authUser, async (req, res) => {
    try {
        const order = await Order.findById(req.params.id)
            .populate("user", "name email usn phone");

        if (!order) {
            return res.status(404).json({
                message: "Order not found."
            });
        }

        if (order.user._id.toString() !== req.userId && req.user.role !== "admin") {
            return res.status(403).json({
                message: "You are not authorized to view this order."
            });
        }

        res.status(200).json({
            success: true,
            order
        });
    } catch (error) {
        res.status(500).json({
            message: "Failed to retrieve order details.",
            error: error.message
        });
    }
});

// PUT: Update order status (Admin or Student cancellation)
router.put("/:id/status", authUser, async (req, res) => {
    try {
        const { orderStatus, paymentStatus } = req.body;
        const order = await Order.findById(req.params.id);

        if (!order) {
            return res.status(404).json({
                message: "Order not found."
            });
        }

        const isAdmin = req.user.role === "admin";
        const isOwner = order.user.toString() === req.userId;

        if (!isAdmin && !isOwner) {
            return res.status(403).json({
                message: "Not authorized to update this order."
            });
        }

        const previousStatus = order.orderStatus;

        // Student can only cancel if it's currently "Placed"
        if (!isAdmin && isOwner) {
            if (orderStatus !== "Cancelled") {
                return res.status(403).json({
                    message: "Students can only cancel placed orders."
                });
            }
            if (previousStatus !== "Placed") {
                return res.status(400).json({
                    message: `Cannot cancel order that is already ${previousStatus}.`
                });
            }

            if (order.stockDeducted) {
                await adjustStockForItems(order.items, "restore");
                order.stockDeducted = false;
            }
            order.orderStatus = "Cancelled";
        }

        // Admin can update any status
        if (isAdmin) {
            if (orderStatus) {
                const validStatuses = ["Placed", "Processing", "Delivered", "Cancelled"];
                if (!validStatuses.includes(orderStatus)) {
                    return res.status(400).json({
                        message: "Invalid status value."
                    });
                }

                // Restore stock when cancelling an order whose stock was deducted
                if (orderStatus === "Cancelled" && previousStatus !== "Cancelled") {
                    if (order.stockDeducted) {
                        await adjustStockForItems(order.items, "restore");
                        order.stockDeducted = false;
                    }
                }

                // Deduct stock when reactivating a cancelled order, or fulfilling a legacy order
                const reactivating = previousStatus === "Cancelled" && orderStatus !== "Cancelled";
                const fulfillingLegacy =
                    !order.stockDeducted &&
                    previousStatus !== "Cancelled" &&
                    (orderStatus === "Processing" || orderStatus === "Delivered");

                if (reactivating || fulfillingLegacy) {
                    const stockResult = await adjustStockForItems(order.items, "deduct");
                    if (!stockResult.ok) {
                        return res.status(stockResult.status).json({
                            message: stockResult.message
                        });
                    }
                    order.stockDeducted = true;
                }

                order.orderStatus = orderStatus;

                // Mark COD payment as completed once delivered unless overridden
                if (orderStatus === "Delivered" && !paymentStatus && order.paymentStatus === "Pending") {
                    order.paymentStatus = "Completed";
                }
            }
            if (paymentStatus) {
                order.paymentStatus = paymentStatus;
            }
        }

        await order.save();
        await order.populate("user", "name email usn phone");

        res.status(200).json({
            success: true,
            message: `Order status updated to ${order.orderStatus}`,
            order
        });
    } catch (error) {
        res.status(500).json({
            message: "Failed to update order status.",
            error: error.message
        });
    }
});

module.exports = router;
