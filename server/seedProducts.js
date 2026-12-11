const mongoose = require("mongoose");
const path = require("path");
require("dotenv").config({ path: path.join(__dirname, ".env") });

const Product = require("./Models/Product");

const sampleProducts = [
    {
        name: "Scientific Calculator FX-991",
        description:
            "Non-programmable 417-function scientific calculator approved for university engineering and science exams with dual solar and battery power.",
        price: 899,
        category: "Electronics & Gadgets",
        stock: 18,
        image: "https://thumb.wikimedia.org/wikipedia/commons/thumb/8/8f/Casio_fx-991ES_Calculator_New.jpg/960px-Casio_fx-991ES_Calculator_New.jpg"
    },
    {
        name: "Engineering Drawing & Geometry Kit",
        description:
            "Complete precision drafting set including metal compass, divider, 180-degree protractor, set squares, and scale in a protective hard case.",
        price: 249,
        category: "Lab & Study Materials",
        stock: 25,
        image: "https://thumb.wikimedia.org/wikipedia/commons/thumb/4/45/Compass_%28drawing_tool%29.jpg/960px-Compass_%28drawing_tool%29.jpg"
    },
    {
        name: "A4 Ruled Lab Record Book (200 Pages)",
        description:
            "Hardbound A4 practical lab record notebook with single-side ruled and blank graph sheets, ideal for college lab submissions.",
        price: 120,
        category: "Books & Textbooks",
        stock: 30,
        image: "https://thumb.wikimedia.org/wikipedia/commons/thumb/7/71/A_notebook.jpg/960px-A_notebook.jpg"
    },
    {
        name: "Highlighter & Sticky Notes Study Pack",
        description:
            "Pack of 5 pastel chisel-tip highlighters and 400 neon sticky index tabs for textbook revision and exam preparation.",
        price: 95,
        category: "Stationery",
        stock: 40,
        image: "https://thumb.wikimedia.org/wikipedia/commons/thumb/c/c1/Highlighting_pens.jpg/960px-Highlighting_pens.jpg"
    },
    {
        name: "LED Rechargeable Study Desk Lamp",
        description:
            "Eye-care 3-brightness-level flexible gooseneck LED desk lamp with USB charging and built-in pen holder for hostel study tables.",
        price: 499,
        category: "Hostel & Room Essentials",
        stock: 14,
        image: "https://thumb.wikimedia.org/wikipedia/commons/thumb/f/fa/A_desk_lamp.jpg/960px-A_desk_lamp.jpg"
    },
    {
        name: "Insulated Steel Water Bottle (1L)",
        description:
            "Double-wall vacuum insulated stainless steel flask that keeps water cold for 24 hours across classes, labs, and campus sports.",
        price: 349,
        category: "Hostel & Room Essentials",
        stock: 22,
        image: "https://thumb.wikimedia.org/wikipedia/commons/thumb/8/83/A_stainless_steel_thermoflask.jpg/960px-A_stainless_steel_thermoflask.jpg"
    },
    {
        name: "Wireless Optical Mouse (Silent Click)",
        description:
            "Ergonomic 2.4GHz wireless laptop mouse with quiet click switches, 1600 DPI tracking, and nano USB receiver for library and coding use.",
        price: 549,
        category: "Electronics & Gadgets",
        stock: 16,
        image: "https://thumb.wikimedia.org/wikipedia/commons/thumb/7/77/A_wireless_computer_mouse.jpg/960px-A_wireless_computer_mouse.jpg"
    },
    {
        name: "Campus Fleece Pullover Hoodie",
        description:
            "Soft cotton-blend unisex campus hoodie with front kangaroo pocket and warm fleece lining, ideal for early morning lectures.",
        price: 799,
        category: "Clothing & Accessories",
        stock: 3,
        image: "https://images.unsplash.com/photo-1620799140188-3b2a02fd9a77?auto=format&fit=crop&w=600&q=80"
    },
    {
        name: "Badminton Racket & Shuttlecock Set",
        description:
            "Pair of lightweight aluminum-frame badminton rackets with 3 nylon shuttlecocks and a zip carry cover for evening hostel games.",
        price: 649,
        category: "Sports & Fitness",
        stock: 10,
        image: "https://images.unsplash.com/photo-1521537634581-0dced2fee2ef?auto=format&fit=crop&w=600&q=80"
    }
];

async function seedProducts() {
    await mongoose.connect(process.env.MONGO_URI);
    let insertedCount = 0;
    let updatedCount = 0;

    for (const item of sampleProducts) {
        const existing = await Product.findOne({ name: item.name });
        if (!existing) {
            await Product.create(item);
            insertedCount += 1;
            console.log(`Added: ${item.name}`);
        } else {
            existing.image = item.image;
            await existing.save();
            updatedCount += 1;
            console.log(`Updated image: ${item.name}`);
        }
    }

    const total = await Product.countDocuments();
    console.log(`Done. Added: ${insertedCount}, Updated: ${updatedCount}, Total products in DB: ${total}`);
    await mongoose.disconnect();
}

seedProducts().catch((err) => {
    console.error("Seed error:", err.message);
    process.exit(1);
});
