// server.js or routes/paltrack.js
const express = require('express');
const router = express.Router();
const { db } = require('./db_pp_farm'); // Import your database client instance

router.get('/api/paltrack/farms', async (req, res) => {
  try {
    // Query all records from Paltrack pp_farm table
    const result = await db.query(`
      SELECT 
        CLIENT_CODE, FARM_CODE, LONG_DESC, MED_DESC, NAME, CONTACT_PERSON,
        POST_ADDRESS1, POST_ADDRESS2, POST_ADDRESS3, POST_POSTAL_CODE,
        PHYS_ADDRESS1, PHYS_ADDRESS2, PHYS_ADDRESS3, PHYS_POSTAL_CODE,
        VAT_NUMBER, BIN_HIRE_DAILY_RATES, ACTIVE, CONTACT_EMAIL,
        CONTACT_CELLULAR, CONTACT_PHONE, COOLROOM_RATE, HANDLING_FEE,
        FARM_CODE_ID, TRANS_DATE_TIME, TRANS_USER, POST_SAME_PHYSICAL,
        PH_MEMBER, ACCOUNT_NO, FAX, SHAREHOLDING, ACCOUNT_DESCRIPTION,
        ACTIVE_FOR_EXTERNAL_SYSTEMS, PICK_CODE, PALCLIENT, CURN_NUMBER
      FROM pp_farm
      ORDER BY NAME ASC
    `);

    res.json({ farms: result.rows });
  } catch (error) {
    console.error('Error fetching Paltrack farms:', error);
    res.status(500).json({ error: 'Failed to retrieve farm records from Paltrack database.' });
  }
});

module.exports = router;