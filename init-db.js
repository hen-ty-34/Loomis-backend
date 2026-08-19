const mysql = require("mysql2/promise");
require("dotenv").config();

async function initDatabase() {
  const connection = await mysql.createConnection({
    host: process.env.DB_HOST,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    port: process.env.DB_PORT,
  });

  try {
    console.log("Creating database...");
    await connection.query(`CREATE DATABASE IF NOT EXISTS ${process.env.DB_NAME}`);
    console.log("✓ Database created");

    await connection.changeUser({ database: process.env.DB_NAME });

    // Drop existing tables if they exist
    console.log("Cleaning up old tables...");
    await connection.query("DROP TABLE IF EXISTS shipment_tracking");
    await connection.query("DROP TABLE IF EXISTS shipments");
    console.log("✓ Old tables cleaned");

    // Create shipments table
    console.log("Creating shipments table...");
    await connection.query(`
      CREATE TABLE IF NOT EXISTS shipments (
        id INT AUTO_INCREMENT PRIMARY KEY,
        tracking_number VARCHAR(50) UNIQUE NOT NULL,
        customer_name VARCHAR(100) NOT NULL,
        origin VARCHAR(100) NOT NULL,
        destination VARCHAR(100) NOT NULL,
        current_location VARCHAR(100) NOT NULL,
        status VARCHAR(100) NOT NULL,
        estimated_delivery DATE,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      )
    `);
    console.log("✓ Shipments table created");

    // Create admins table
    console.log("Creating admins table...");
    await connection.query(`
      CREATE TABLE IF NOT EXISTS admins (
        id INT AUTO_INCREMENT PRIMARY KEY,
        name VARCHAR(100) NOT NULL,
        email VARCHAR(100) UNIQUE NOT NULL,
        password VARCHAR(255) NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      )
    `);
    console.log("✓ Admins table created");

    // Create shipment_tracking table
    console.log("Creating shipment_tracking table...");
    await connection.query(`
      CREATE TABLE IF NOT EXISTS shipment_tracking (
        id INT AUTO_INCREMENT PRIMARY KEY,
        shipment_id INT NOT NULL,
        status VARCHAR(50) NOT NULL,
        location VARCHAR(100) NOT NULL,
        description TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (shipment_id) REFERENCES shipments(id)
      )
    `);
    console.log("✓ Shipment tracking table created");

    // Insert sample shipments
    console.log("Inserting sample shipments...");
    const shipments = [
      {
        tracking_number: "LOG-2026-0001",
        customer_name: "John Doe",
        origin: "Accra, Ghana",
        destination: "London, United Kingdom",
        current_location: "Lagos, Nigeria",
        status: "In Transit",
        estimated_delivery: "2026-08-25",
      },
      {
        tracking_number: "LOG-2026-0002",
        customer_name: "European Logistics Ltd",
        origin: "Rotterdam, Netherlands",
        destination: "Dubai, UAE",
        current_location: "Suez Canal",
        status: "In transit",
        estimated_delivery: "2026-08-28",
      },
      {
        tracking_number: "LOG-2026-0003",
        customer_name: "Asia Pacific Holdings",
        origin: "Tokyo, Japan",
        destination: "Los Angeles, USA",
        current_location: "Tokyo Port",
        status: "Preparing shipment",
        estimated_delivery: "2026-09-12",
      },
      {
        tracking_number: "LMI-2048",
        customer_name: "Apex Security Group",
        origin: "New York, USA",
        destination: "Frankfurt, Germany",
        current_location: "Frankfurt, Germany",
        status: "Customs verification",
        estimated_delivery: "2026-08-15",
      },
      {
        tracking_number: "LMI-1057",
        customer_name: "Nordic Vault Holdings",
        origin: "London, UK",
        destination: "Zurich, Switzerland",
        current_location: "Zurich, Switzerland",
        status: "Delivered",
        estimated_delivery: "2026-08-07",
      },
    ];

    for (const shipment of shipments) {
      try {
        await connection.query(
          `INSERT INTO shipments (tracking_number, customer_name, origin, destination, current_location, status, estimated_delivery)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [
            shipment.tracking_number,
            shipment.customer_name,
            shipment.origin,
            shipment.destination,
            shipment.current_location,
            shipment.status,
            shipment.estimated_delivery,
          ]
        );
      } catch (err) {
        if (err.code === "ER_DUP_ENTRY") {
          console.log(`  Skipping duplicate: ${shipment.tracking_number}`);
        } else {
          throw err;
        }
      }
    }
    console.log("✓ Sample shipments inserted");

    // Insert tracking history
    console.log("Inserting tracking history...");
    const trackingHistory = [
      {
        tracking_number: "LOG-2026-0001",
        events: [
          {
            status: "Shipment Created",
            location: "Accra, Ghana",
            description: "Shipment information was created.",
          },
          {
            status: "Picked Up",
            location: "Accra, Ghana",
            description: "Shipment was collected from the sender.",
          },
          {
            status: "Departed Origin",
            location: "Accra, Ghana",
            description: "Shipment departed the origin facility.",
          },
          {
            status: "In Transit",
            location: "Lagos, Nigeria",
            description: "Shipment is currently moving toward its destination.",
          },
        ],
      },
      {
        tracking_number: "LOG-2026-0002",
        events: [
          {
            status: "Preparing shipment",
            location: "Rotterdam, Netherlands",
            description: "Shipment being prepared for departure.",
          },
          {
            status: "Dispatched",
            location: "Rotterdam Port",
            description: "Cargo loaded and vessel departed.",
          },
          {
            status: "In transit",
            location: "Suez Canal",
            description: "Transiting through Suez Canal.",
          },
        ],
      },
    ];

    for (const tracking of trackingHistory) {
      const [shipmentResult] = await connection.query(
        "SELECT id FROM shipments WHERE tracking_number = ?",
        [tracking.tracking_number]
      );

      if (shipmentResult.length > 0) {
        const shipmentId = shipmentResult[0].id;
        for (const event of tracking.events) {
          await connection.query(
            `INSERT INTO shipment_tracking (shipment_id, status, location, description)
             VALUES (?, ?, ?, ?)`,
            [shipmentId, event.status, event.location, event.description]
          );
        }
      }
    }
    console.log("✓ Tracking history inserted");

    console.log("\n✓ Database initialization complete!");
  } catch (error) {
    console.error("Database initialization error:", error);
  } finally {
    await connection.end();
  }
}

initDatabase();
