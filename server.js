const express = require("express");
const cors = require("cors");
require("dotenv").config();

const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");

const db = require("./db");

const app = express();

const authenticateAdmin = require("./middleware/auth");

const toTitleCase = (value) => {
  if (!value) return value;
  return value
    .split(" ")
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(" ");
};

const formatDate = (value) => {
  if (!value) return null;

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;

  return date.toISOString().slice(0, 10);
};

const formatTimestamp = (value) => {
  if (!value) return null;

  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
};

const normalizeShipment = (shipment, trackingHistory = []) => ({
  id: shipment.id,
  trackingNumber: shipment.tracking_number,
  customerName: shipment.customer_name,
  origin: shipment.origin,
  destination: shipment.destination,
  currentLocation: shipment.current_location,
  status: toTitleCase(shipment.status),
  estimatedDelivery: formatDate(shipment.estimated_delivery),
  created_at: formatTimestamp(shipment.created_at),
  updated_at: formatTimestamp(shipment.updated_at),
  trackingHistory: trackingHistory.map((entry) => ({
    id: entry.id,
    status: entry.status,
    location: entry.location,
    description: entry.description,
    created_at: formatTimestamp(entry.created_at ?? entry.date),
  })),
});

app.use(cors());
app.options(/.*/, cors());
app.use(express.json());

app.use((req, res, next) => {
  console.log(new Date().toISOString(), req.method, req.url);
  next();
});

app.get("/api/test-db", async (req, res) => {
  try {
    const [rows] = await db.query("SELECT 1 AS result");

    res.json({
      success: true,
      message: "Logistics database connected successfully",
      data: rows,
    });
  } catch (error) {
    console.error("Database error:", error);

    res.status(500).json({
  success: false,
  message: "Database connection failed",
  error: error.message,
});
    
    
  }
});

app.get("/api/shipments/:trackingNumber", async (req, res) => {
  try {
    const { trackingNumber } = req.params;

    const [shipments] = await db.query(
      `
      SELECT
        id,
        tracking_number,
        customer_name,
        origin,
        destination,
        current_location,
        status,
        estimated_delivery,
        DATE_FORMAT(created_at, '%Y-%m-%dT%H:%i:%sZ') AS created_at,
        DATE_FORMAT(updated_at, '%Y-%m-%dT%H:%i:%sZ') AS updated_at
      FROM shipments
      WHERE tracking_number = ?
      `,
      [trackingNumber]
    );

    if (shipments.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Shipment not found",
      });
    }

    const shipment = shipments[0];

    const [trackingHistory] = await db.query(
      `
      SELECT
        id,
        status,
        location,
        description,
        DATE_FORMAT(COALESCE(created_at, CURRENT_TIMESTAMP), '%Y-%m-%dT%H:%i:%sZ') AS created_at
      FROM shipment_tracking
      WHERE shipment_id = ?
      ORDER BY created_at ASC
      `,
      [shipment.id]
    );

    return res.json({
      success: true,
      shipment: normalizeShipment(shipment, trackingHistory),
    });
  } catch (error) {
    console.error("Tracking error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to retrieve shipment",
    });
  }
});

app.put(
  "/api/shipments/:trackingNumber",
  authenticateAdmin,
  async (req, res) => {
  try {
    const { trackingNumber } = req.params;

    const {
      status,
      currentLocation,
      description,
    } = req.body;

    if (!status || !currentLocation) {
      return res.status(400).json({
        success: false,
        message: "Status and current location are required.",
      });
    }

    const [shipments] = await db.query(
      `
      SELECT id
      FROM shipments
      WHERE tracking_number = ?
      `,
      [trackingNumber]
    );

    if (shipments.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Shipment not found.",
      });
    }

    const shipmentId = shipments[0].id;

    await db.query(
      `
      UPDATE shipments
      SET
        status = ?,
        current_location = ?
      WHERE id = ?
      `,
      [
        status,
        currentLocation,
        shipmentId,
      ]
    );

    await db.query(
      `
      INSERT INTO shipment_tracking (
        shipment_id,
        status,
        location,
        description
      )
      VALUES (?, ?, ?, ?)
      `,
      [
        shipmentId,
        status,
        currentLocation,
        description || `Shipment status updated to ${status}.`,
      ]
    );

    res.json({
      success: true,
      message: "Shipment updated successfully.",
    });

  } catch (error) {
    console.error("Update shipment error:", error);

    res.status(500).json({
      success: false,
      message: "Unable to update shipment.",
    });
  }
});

app.post(
  "/api/shipments",
  authenticateAdmin,
  async (req, res) => {
  try {
    const {
      trackingNumber,
      customerName,
      origin,
      destination,
      currentLocation,
      status,
      estimatedDelivery,
    } = req.body || {};

    if (!customerName || !origin || !destination || !estimatedDelivery) {
      return res.status(400).json({
        success: false,
        message: "Customer name, origin, destination and estimated delivery are required.",
      });
    }

    

    const generatedTrackingNumber =
      trackingNumber ||
      `LOG-${new Date().getFullYear()}-${String(
        Math.floor(100000 + Math.random() * 900000)
      ).padStart(6, "0")}`;

    const [result] = await db.query(
      `INSERT INTO shipments (
        tracking_number,
        customer_name,
        origin,
        destination,
        current_location,
        status,
        estimated_delivery
      ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        generatedTrackingNumber,
        customerName,
        origin,
        destination,
        currentLocation || origin,
        status || "Pending",
        estimatedDelivery,
      ]
    );

    const shipmentId = result.insertId;

    await db.query(
      `INSERT INTO shipment_tracking (
        shipment_id,
        status,
        location,
        description
      ) VALUES (?, ?, ?, ?)`,
      [
        shipmentId,
        "Shipment Created",
        currentLocation || origin,
        "Shipment has been created and is awaiting pickup.",
      ]
    );

    const [rows] = await db.query(
      `SELECT
        id,
        tracking_number,
        customer_name,
        origin,
        destination,
        current_location,
        status,
        estimated_delivery
      FROM shipments
      WHERE id = ?`,
      [shipmentId]
    );

    const createdShipment = rows[0];
    const [createdHistory] = await db.query(
      `SELECT id, status, location, description, DATE_FORMAT(COALESCE(created_at, CURRENT_TIMESTAMP), '%Y-%m-%dT%H:%i:%sZ') AS created_at FROM shipment_tracking WHERE shipment_id = ? ORDER BY id ASC`,
      [shipmentId]
    );

    return res.status(201).json({
      success: true,
      message: "Shipment created successfully.",
      shipment: normalizeShipment(createdShipment, createdHistory),
    });
  } catch (error) {
    console.error("Create shipment error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to create shipment.",
    });
  }
});

const PORT = process.env.PORT || 5000;

app.get(
  "/api/shipments",
  authenticateAdmin,
  async (req, res) => {
  try {
    const [shipments] = await db.query(`
      SELECT
        id,
        tracking_number,
        customer_name,
        origin,
        destination,
        current_location,
        status,
        estimated_delivery,
        created_at,
        updated_at
      FROM shipments
      ORDER BY created_at DESC
    `);

    res.json({
      success: true,
      shipments,
    });

  } catch (error) {
    console.error("Get shipments error:", error);

    res.status(500).json({
      success: false,
      message: "Unable to retrieve shipments.",
    });
  }
});

app.post("/api/admin/create", async (req, res) => {
  try {
    const {
      name,
      email,
      password,
    } = req.body;

    if (!name || !email || !password) {
      return res.status(400).json({
        success: false,
        message:
          "Name, email and password are required.",
      });
    }

    if (password.length < 8) {
      return res.status(400).json({
        success: false,
        message:
          "Password must be at least 8 characters.",
      });
    }

    const [existingAdmins] = await db.query(
      "SELECT id FROM admins WHERE email = ?",
      [email]
    );

    if (existingAdmins.length > 0) {
      return res.status(409).json({
        success: false,
        message: "An admin with this email already exists.",
      });
    }

    const hashedPassword = await bcrypt.hash(
      password,
      12
    );

    const [result] = await db.query(
      `
      INSERT INTO admins (
        name,
        email,
        password
      )
      VALUES (?, ?, ?)
      `,
      [
        name,
        email,
        hashedPassword,
      ]
    );

    res.status(201).json({
      success: true,
      message: "Admin account created successfully.",
      adminId: result.insertId,
    });

  } catch (error) {
    console.error("Create admin error:", error);

    res.status(500).json({
      success: false,
      message: "Unable to create admin account.",
    });
  }
});

app.post("/api/admin/login", async (req, res) => {
  try {
    const {
      email,
      password,
    } = req.body;

    if (!email || !password) {
      return res.status(400).json({
        success: false,
        message:
          "Email and password are required.",
      });
    }

    const [admins] = await db.query(
      `
      SELECT
        id,
        name,
        email,
        password
      FROM admins
      WHERE email = ?
      `,
      [email]
    );

    if (admins.length === 0) {
      return res.status(401).json({
        success: false,
        message: "Invalid email or password.",
      });
    }

    const admin = admins[0];

    const passwordMatches =
      await bcrypt.compare(
        password,
        admin.password
      );

    if (!passwordMatches) {
      return res.status(401).json({
        success: false,
        message: "Invalid email or password.",
      });
    }

    const token = jwt.sign(
      {
        id: admin.id,
        email: admin.email,
        name: admin.name,
      },
      process.env.JWT_SECRET,
      {
        expiresIn: "8h",
      }
    );

    res.json({
      success: true,
      message: "Login successful.",
      token,
      admin: {
        id: admin.id,
        name: admin.name,
        email: admin.email,
      },
    });

  } catch (error) {
    console.error("Admin login error:", error);

    res.status(500).json({
      success: false,
      message: "Unable to log in.",
    });
  }
});

app.get("/api/debug/database", async (req, res) => {
  try {
    const [result] = await db.query(`
      SELECT
        DATABASE() AS database_name,
        USER() AS mysql_user
    `);

    res.json({
      success: true,
      database: result[0].database_name,
      mysqlUser: result[0].mysql_user,
    });

  } catch (error) {
    console.error(error);

    res.status(500).json({
      success: false,
      message: "Unable to check database.",
    });
  }
});

// Global error handlers
process.on("unhandledRejection", (reason, promise) => {
  console.error("Unhandled Rejection at:", promise, "reason:", reason);
  process.exit(1);
});

process.on("uncaughtException", (error) => {
  console.error("Uncaught Exception:", error);
  process.exit(1);
});

app.get("/api/debug/tables", async (req, res) => {
  try {
    const [database] = await db.query("SELECT DATABASE() AS database_name");

    const [tables] = await db.query("SHOW TABLES");

    res.json({
      success: true,
      database: database[0].database_name,
      tables,
    });
  } catch (error) {
    console.error("Tables error:", error);

    res.status(500).json({
      success: false,
      message: error.message,
    });
  }
});

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`Logistics server running on http://localhost:${PORT}`);
  });
}

module.exports = app;