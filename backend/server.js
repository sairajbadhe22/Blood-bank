const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const path = require('path');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(helmet());
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, '../frontend')));

// Rate limiting
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 100
});
app.use(limiter);

// MongoDB Connection with better error handling
const connectDB = async () => {
  try {
    // Use environment variable or fallback to local MongoDB
    const mongoUri = process.env.MONGODB_URI || 'mongodb://localhost:27017/bloodbank';

    console.log('🔗 Attempting to connect to MongoDB...');

    const conn = await mongoose.connect(mongoUri, {
      useNewUrlParser: true,
      useUnifiedTopology: true,
      serverSelectionTimeoutMS: 5000, // Timeout after 5 seconds
    });

    console.log('✅ MongoDB Connected:', conn.connection.host);
    console.log('📊 Database:', conn.connection.name);

  } catch (error) {
    console.error('❌ MongoDB connection error:', error.message);
    console.log('\n💡 Quick fixes:');
    console.log('   1. Make sure .env file exists with MONGODB_URI');
    console.log('   2. For local MongoDB: run "mongod" in terminal');
    console.log('   3. Or use: mongodb://localhost:27017/bloodbank');

    // Don't exit - let the server run without DB for demo
    console.log('🚀 Server starting without database connection (demo mode)');
  }
};

// Schemas
const donorSchema = new mongoose.Schema({
  name: { type: String, required: true },
  age: { type: Number, required: true, min: 18, max: 65 },
  bloodGroup: { type: String, required: true, enum: ['A+', 'A-', 'B+', 'B-', 'O+', 'O-', 'AB+', 'AB-'] },
  city: { type: String, required: true },
  contact: { type: String, required: true },
  lastDonation: { type: Date },
  healthConditions: { type: String },
  isActive: { type: Boolean, default: true },
  createdAt: { type: Date, default: Date.now }
});

const requestSchema = new mongoose.Schema({
  patientName: { type: String, required: true },
  bloodGroup: { type: String, required: true, enum: ['A+', 'A-', 'B+', 'B-', 'O+', 'O-', 'AB+', 'AB-'] },
  unitsRequired: { type: Number, required: true, min: 1, max: 10 },
  hospital: { type: String, required: true },
  city: { type: String, required: true },
  urgency: { type: String, required: true, enum: ['low', 'medium', 'high', 'critical'] },
  contactPerson: { type: String, required: true },
  contactNumber: { type: String, required: true },
  additionalInfo: { type: String },
  status: { type: String, default: 'pending', enum: ['pending', 'fulfilled', 'cancelled'] },
  createdAt: { type: Date, default: Date.now }
});

const Donor = mongoose.model('Donor', donorSchema);
const Request = mongoose.model('Request', requestSchema);

// Blood compatibility
const bloodCompatibility = {
  'A+': ['A+', 'A-', 'O+', 'O-'],
  'A-': ['A-', 'O-'],
  'B+': ['B+', 'B-', 'O+', 'O-'],
  'B-': ['B-', 'O-'],
  'AB+': ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'],
  'AB-': ['A-', 'B-', 'AB-', 'O-'],
  'O+': ['O+', 'O-'],
  'O-': ['O-']
};

// ==================== ROUTES ====================

// Dashboard Stats
app.get('/api/dashboard/stats', async (req, res) => {
  try {
    if (mongoose.connection.readyState !== 1) {
      return res.json({
        totalDonors: 12,
        activeRequests: 3,
        bloodUnits: 45,
        livesSaved: 135,
        bloodUnitsByGroup: [],
        note: 'Demo data - Database not connected'
      });
    }

    const totalDonors = await Donor.countDocuments({ isActive: true });
    const activeRequests = await Request.countDocuments({ status: 'pending' });

    const bloodUnitsByGroup = await Donor.aggregate([
      { $match: { isActive: true } },
      { $group: { _id: '$bloodGroup', count: { $sum: 1 } } }
    ]);

    const totalUnits = bloodUnitsByGroup.reduce((sum, group) => sum + group.count, 0);
    const livesSaved = Math.floor(totalUnits * 3);

    res.json({
      totalDonors,
      activeRequests,
      bloodUnits: totalUnits,
      livesSaved,
      bloodUnitsByGroup
    });
  } catch (error) {
    console.error('Dashboard stats error:', error);
    res.status(500).json({ error: 'Failed to fetch dashboard stats' });
  }
});

// Donor Registration
app.post('/api/donors', async (req, res) => {
  try {
    if (mongoose.connection.readyState !== 1) {
      return res.status(503).json({ error: 'Database not available' });
    }

    const donorData = {
      ...req.body,
      city: req.body.city.toLowerCase() // Normalize city to lowercase
    };

    const donor = new Donor(donorData);
    await donor.save();

    res.status(201).json({
      message: 'Donor registered successfully!',
      donor: donor
    });
  } catch (error) {
    console.error('Donor registration error:', error);
    res.status(400).json({ error: 'Failed to create donor: ' + error.message });
  }
});

// Donor Search - CORRECTED VERSION
app.get('/api/donors/search', async (req, res) => {
  try {
    const { bloodGroup, city } = req.query;

    console.log('🔍 Search request received:', { bloodGroup, city });

    if (!bloodGroup || !city) {
      return res.status(400).json({ error: 'Blood group and city are required' });
    }

    // Check database connection
    if (mongoose.connection.readyState !== 1) {
      console.log('⚠️ Database not connected, returning demo data');

      // Enhanced demo data with more realistic donors
      const demoDonors = [
        {
          _id: "demo1",
          name: "Rajiv Sharma",
          age: 35,
          bloodGroup: bloodGroup, // Use the searched blood group
          city: city.toLowerCase(),
          contact: "98765-43210",
          lastDonation: "2024-01-15",
          healthConditions: "None",
          isActive: true
        },
        {
          _id: "demo2",
          name: "Priya Kumar",
          age: 28,
          bloodGroup: "O+", // Alternative donor
          city: city.toLowerCase(),
          contact: "98765-12345",
          lastDonation: "2024-02-20",
          healthConditions: "None",
          isActive: true
        },
        {
          _id: "demo3",
          name: "Amit Patel",
          age: 32,
          bloodGroup: "A+", // Another alternative
          city: city.toLowerCase(),
          contact: "98765-67890",
          lastDonation: "2024-03-10",
          healthConditions: "None",
          isActive: true
        }
      ];

      // Filter exact matches (same blood group)
      const exactMatches = demoDonors.filter(d => d.bloodGroup === bloodGroup);

      // Filter alternative matches (compatible blood groups)
      const alternativeMatches = demoDonors.filter(d =>
        d.bloodGroup !== bloodGroup &&
        bloodCompatibility[bloodGroup]?.includes(d.bloodGroup)
      );

      console.log(`📊 Demo results: ${exactMatches.length} exact, ${alternativeMatches.length} alternative`);

      return res.json({
        exactMatches,
        alternativeMatches,
        searchCriteria: { bloodGroup, city },
        note: 'Demo data - Database not connected'
      });
    }

    // Database is connected - search real data
    console.log('🔍 Searching in database...');

    const compatibleGroups = bloodCompatibility[bloodGroup] || [];
    console.log('✅ Compatible blood groups for', bloodGroup, ':', compatibleGroups);

    // Search for donors in the city with compatible blood groups
    const donors = await Donor.find({
      city: { $regex: city, $options: 'i' }, // Case insensitive search
      bloodGroup: { $in: compatibleGroups },
      isActive: true
    }).sort({ createdAt: -1 }); // Sort by newest first

    console.log(`✅ Found ${donors.length} total compatible donors in database`);

    // Separate exact matches from alternative matches
    const exactMatches = donors.filter(d => d.bloodGroup === bloodGroup);
    const alternativeMatches = donors.filter(d => d.bloodGroup !== bloodGroup);

    console.log(`📊 Results: ${exactMatches.length} exact matches, ${alternativeMatches.length} alternative matches`);

    // Format dates for response
    const formatDonor = (donor) => ({
      ...donor._doc,
      lastDonation: donor.lastDonation ? donor.lastDonation.toISOString().split('T')[0] : 'Not specified'
    });

    res.json({
      exactMatches: exactMatches.map(formatDonor),
      alternativeMatches: alternativeMatches.map(formatDonor),
      searchCriteria: { bloodGroup, city },
      summary: {
        totalFound: donors.length,
        exactMatches: exactMatches.length,
        alternativeMatches: alternativeMatches.length
      }
    });

  } catch (error) {
    console.error('❌ Donor search error:', error);
    res.status(500).json({
      error: 'Failed to search donors: ' + error.message,
      details: 'Check server logs for more information'
    });
  }
});

// Blood Request - THIS WAS MISSING!
app.post('/api/requests', async (req, res) => {
  try {
    if (mongoose.connection.readyState !== 1) {
      return res.status(503).json({ error: 'Database not available' });
    }

    const requestData = {
      ...req.body,
      city: req.body.city.toLowerCase(), // Normalize city to lowercase
      createdAt: new Date()
    };

    const request = new Request(requestData);
    await request.save();

    res.status(201).json({
      message: 'Blood request submitted successfully!',
      request: request
    });
  } catch (error) {
    console.error('Blood request error:', error);
    res.status(400).json({ error: 'Failed to create request: ' + error.message });
  }
});

// Get all requests (for testing)
app.get('/api/requests', async (req, res) => {
  try {
    if (mongoose.connection.readyState !== 1) {
      return res.status(503).json({ error: 'Database not available' });
    }

    const requests = await Request.find().sort({ createdAt: -1 });
    res.json(requests);
  } catch (error) {
    console.error('Get requests error:', error);
    res.status(500).json({ error: 'Failed to fetch requests' });
  }
});

// Get all donors (for testing)
app.get('/api/donors', async (req, res) => {
  try {
    if (mongoose.connection.readyState !== 1) {
      return res.status(503).json({ error: 'Database not available' });
    }

    const donors = await Donor.find().sort({ createdAt: -1 });
    res.json(donors);
  } catch (error) {
    console.error('Get donors error:', error);
    res.status(500).json({ error: 'Failed to fetch donors' });
  }
});

// Add Sample Data - PUT THIS IN server.js
app.post('/api/sample-data', async (req, res) => {
  try {
    if (mongoose.connection.readyState !== 1) {
      return res.status(503).json({ error: 'Database not available' });
    }

    // Clear existing data first
    await Donor.deleteMany({});
    await Request.deleteMany({});

    const sampleDonors = [
      {
        name: "Rajiv Sharma",
        age: 35,
        bloodGroup: "O+",
        city: "mumbai",
        contact: "98765-43210",
        lastDonation: new Date('2024-01-15'),
        healthConditions: "None",
        isActive: true
      },
      {
        name: "Priya Kumar",
        age: 28,
        bloodGroup: "O-",
        city: "mumbai",
        contact: "98765-12345",
        lastDonation: new Date('2024-02-20'),
        healthConditions: "None",
        isActive: true
      },
      {
        name: "Amit Patel",
        age: 32,
        bloodGroup: "A+",
        city: "mumbai",
        contact: "98765-67890",
        lastDonation: new Date('2024-03-10'),
        healthConditions: "None",
        isActive: true
      },
      {
        name: "Sneha Desai",
        age: 25,
        bloodGroup: "B+",
        city: "pune",
        contact: "98765-11111",
        lastDonation: new Date('2024-01-30'),
        healthConditions: "None",
        isActive: true
      },
      {
        name: "Rahul Verma",
        age: 40,
        bloodGroup: "AB+",
        city: "delhi",
        contact: "98765-22222",
        lastDonation: new Date('2024-02-15'),
        healthConditions: "None",
        isActive: true
      }
    ];

    const sampleRequests = [
      {
        patientName: "Patient One",
        bloodGroup: "O+",
        unitsRequired: 2,
        hospital: "City Hospital",
        city: "mumbai",
        urgency: "high",
        contactPerson: "Relative One",
        contactNumber: "98765-99999",
        additionalInfo: "Emergency surgery required",
        status: "pending"
      },
      {
        patientName: "Patient Two",
        bloodGroup: "A+",
        unitsRequired: 1,
        hospital: "General Hospital",
        city: "pune",
        urgency: "medium",
        contactPerson: "Relative Two",
        contactNumber: "98765-88888",
        additionalInfo: "Regular transfusion",
        status: "pending"
      }
    ];

    await Donor.insertMany(sampleDonors);
    await Request.insertMany(sampleRequests);

    console.log('✅ Sample data added:', sampleDonors.length, 'donors,', sampleRequests.length, 'requests');
    res.json({
      message: 'Sample data added successfully!',
      donorsCount: sampleDonors.length,
      requestsCount: sampleRequests.length
    });

  } catch (error) {
    console.error('❌ Sample data error:', error);
    res.status(500).json({ error: 'Failed to add sample data: ' + error.message });
  }
});

// Health check
app.get('/api/health', (req, res) => {
  res.json({
    status: 'OK',
    timestamp: new Date().toISOString(),
    database: mongoose.connection.readyState === 1 ? 'Connected' : 'Disconnected',
    environment: process.env.NODE_ENV || 'development'
  });
});

// Serve frontend for all other routes
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, '../frontend/index.html'));
});

// Start server
const startServer = async () => {
  await connectDB();

  app.listen(PORT, () => {
    console.log(`🚀 Server running on http://localhost:${PORT}`);
    console.log(`📊 Health check: http://localhost:${PORT}/api/health`);
    console.log(`🏥 Blood Bank Application ready!`);
    console.log(`💾 Database status: ${mongoose.connection.readyState === 1 ? 'Connected' : 'Disconnected'}`);
    console.log(`\n📋 Available API Endpoints:`);
    console.log(`   GET  /api/health - Health check`);
    console.log(`   GET  /api/dashboard/stats - Dashboard statistics`);
    console.log(`   POST /api/donors - Register donor`);
    console.log(`   GET  /api/donors/search?bloodGroup=X&city=Y - Search donors`);
    console.log(`   POST /api/requests - Submit blood request`);
    console.log(`   POST /api/sample-data - Add sample data`);
  });
};

startServer();