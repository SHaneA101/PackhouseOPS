/* ============================================================
   PALTRACK.JS
   ============================================================

   Purpose:
   ------------------------------------------------------------
   1. Load carton usage data from the Paltrack API.
   2. Send From / To dates to the API.
   3. Normalize different Paltrack response formats.
   4. Normalize carton type, mark, quantity and date fields.
   5. Pass the data into packing-material.html.
   6. Allow the packing-material page to handle:
        - carton filtering
        - stock deduction
        - duplicate protection
        - stock validation
        - stock-on-hand updates
        - reversal/audit history

   Expected API:
   ------------------------------------------------------------
   GET /api/paltrack/cartons?from=YYYY-MM-DD&to=YYYY-MM-DD

   Example:
   /api/paltrack/cartons?from=2026-09-01&to=2026-09-23

   You can override the API URL by adding this before loading
   paltrack.js:

       <script>
         window.PALTRACK_API_URL =
           '/your/custom/api/endpoint';
       </script>

   ============================================================ */

(function () {

  'use strict';


  /* ==========================================================
     CONFIGURATION
     ========================================================== */

  const API_URL =
    window.PALTRACK_API_URL ||
    '/api/paltrack/cartons';


  /* ==========================================================
     GLOBAL STATE
     ========================================================== */

  window.paltrackData =
    Array.isArray(window.paltrackData)
      ? window.paltrackData
      : [];


  /* ==========================================================
     HELPER: GET DATE VALUE
     ========================================================== */

  function getDate(id) {

    const element =
      document.getElementById(id);

    if (!element) {
      return '';
    }

    return String(
      element.value || ''
    ).trim();
  }


  /* ==========================================================
     HELPER: CLEAN TEXT
     ========================================================== */

  function cleanText(value) {

    if (
      value === null ||
      value === undefined
    ) {
      return '';
    }

    return String(value)
      .trim()
      .replace(/\s+/g, ' ');
  }


  /* ==========================================================
     HELPER: NORMALIZE NUMBER
     ========================================================== */

  function normalizeNumber(value) {

    if (
      value === null ||
      value === undefined ||
      value === ''
    ) {
      return 0;
    }

    /*
     * Handles values such as:
     *
     * 1000
     * "1000"
     * "1,000"
     * "1 000"
     * "1,000.50"
     */

    const cleaned =
      String(value)
        .replace(/,/g, '')
        .replace(/\s/g, '')
        .replace(/[^\d.-]/g, '');

    const number =
      Number(cleaned);

    return Number.isFinite(number)
      ? number
      : 0;
  }


  /* ==========================================================
     NORMALIZE PALTRACK RESPONSE
     ========================================================== */

  function normaliseResponse(payload) {

    /*
     * Paltrack may return:
     *
     * [
     *   {...},
     *   {...}
     * ]
     *
     * or:
     *
     * {
     *   rows: [...]
     * }
     *
     * or:
     *
     * {
     *   data: [...]
     * }
     *
     * or:
     *
     * {
     *   results: [...]
     * }
     *
     * or:
     *
     * {
     *   cartons: [...]
     * }
     */

    if (Array.isArray(payload)) {
      return payload;
    }


    if (
      Array.isArray(
        payload?.rows
      )
    ) {
      return payload.rows;
    }


    if (
      Array.isArray(
        payload?.data
      )
    ) {
      return payload.data;
    }


    if (
      Array.isArray(
        payload?.results
      )
    ) {
      return payload.results;
    }


    if (
      Array.isArray(
        payload?.cartons
      )
    ) {
      return payload.cartons;
    }


    if (
      Array.isArray(
        payload?.items
      )
    ) {
      return payload.items;
    }


    return [];
  }


  /* ==========================================================
     NORMALIZE INDIVIDUAL PALTRACK ROW
     ========================================================== */

  function normaliseRow(row) {

    if (
      !row ||
      typeof row !== 'object'
    ) {
      return {
        raw: row,
        pack: '',
        mark: '',
        quantity: 0,
        date: ''
      };
    }


    /*
     * ----------------------------------------------------------
     * CARTON / PACK TYPE
     * ----------------------------------------------------------
     *
     * Supports many possible Paltrack field names.
     */

    const pack =
      row.pack ??
      row.PACK ??
      row.Pack ??
      row.cartonType ??
      row.carton_type ??
      row.CartonType ??
      row.CARTON_TYPE ??
      row.material ??
      row.Material ??
      row.MATERIAL ??
      row.carton ??
      row.Carton ??
      row.CARTON ??
      row.packCode ??
      row.pack_code ??
      row.PackCode ??
      '';


    /*
     * ----------------------------------------------------------
     * MARK / BRAND
     * ----------------------------------------------------------
     */

    const mark =
      row.mark ??
      row.MARK ??
      row.Mark ??
      row.brand ??
      row.Brand ??
      row.BRAND ??
      row.label ??
      row.Label ??
      row.LABEL ??
      row.cartonMark ??
      row.carton_mark ??
      row.CartonMark ??
      '';


    /*
     * ----------------------------------------------------------
     * QUANTITY
     * ----------------------------------------------------------
     *
     * This is important because Paltrack installations can
     * expose carton usage under different field names.
     */

    const quantity =
      row.quantity ??
      row.QUANTITY ??
      row.Quantity ??
      row.qty ??
      row.QTY ??
      row.Qty ??
      row.cartons ??
      row.CARTONS ??
      row.Cartons ??
      row.ctns ??
      row.CTNS ??
      row.Ctns ??
      row.cartonQuantity ??
      row.carton_quantity ??
      row.CartonQuantity ??
      row.carton_qty ??
      row.CARTON_QTY ??
      row.totalCartons ??
      row.total_cartons ??
      row.TotalCartons ??
      row.used ??
      row.usedQuantity ??
      row.usage ??
      row.Usage ??
      0;


    /*
     * ----------------------------------------------------------
     * DATE
     * ----------------------------------------------------------
     */

    const date =
      row.date ??
      row.DATE ??
      row.Date ??
      row.usageDate ??
      row.usage_date ??
      row.UsageDate ??
      row.packingDate ??
      row.packing_date ??
      row.PackingDate ??
      row.productionDate ??
      row.production_date ??
      row.ProductionDate ??
      row.day ??
      row.Day ??
      row.DAY ??
      '';


    /*
     * ----------------------------------------------------------
     * NORMALIZED OBJECT
     * ----------------------------------------------------------
     */

    return {

      /*
       * Keep original Paltrack record.
       * This is useful for debugging and future fields.
       */

      raw: row,


      /*
       * Standard fields used by packing-material.html.
       */

      pack:
        cleanText(pack),

      mark:
        cleanText(mark),

      quantity:
        normalizeNumber(quantity),

      date:
        cleanText(date)
    };
  }


  /* ==========================================================
     NORMALIZE ALL ROWS
     ========================================================== */

  function normaliseRows(rows) {

    if (!Array.isArray(rows)) {
      return [];
    }

    return rows
      .map(normaliseRow)
      .filter((row) => {

        /*
         * Keep rows that have useful carton information.
         */

        return (
          row.pack ||
          row.mark ||
          row.quantity > 0 ||
          row.date
        );
      });
  }


  /* ==========================================================
     UPDATE STATUS MESSAGE
     ========================================================== */

  function updateStatus(
    message,
    type = 'info'
  ) {

    /*
     * The HTML may have one of these status elements.
     */

    const status =
      document.getElementById(
        'paltrackStatus'
      );


    if (!status) {
      return;
    }


    status.textContent =
      message;


    status.className =
      `paltrack-status ${type}`;
  }


  /* ==========================================================
     UPDATE REFRESH BUTTON
     ========================================================== */

  function setRefreshButtonLoading(
    loading
  ) {

    const button =
      document.getElementById(
        'paltrackRefreshBtn'
      );


    if (!button) {
      return;
    }


    if (loading) {

      button.disabled = true;

      button.dataset.originalText =
        button.textContent;

      button.textContent =
        'Loading…';

    } else {

      button.disabled = false;

      button.textContent =
        button.dataset.originalText ||
        'Refresh';
    }
  }


  /* ==========================================================
     BUILD API URL
     ========================================================== */

  function buildApiUrl(
    from,
    to
  ) {

    /*
     * Using URL() allows both:
     *
     * /api/paltrack/cartons
     *
     * and:
     *
     * https://server.example.com/api/paltrack/cartons
     */

    const url =
      new URL(
        API_URL,
        window.location.href
      );


    url.searchParams.set(
      'from',
      from
    );


    url.searchParams.set(
      'to',
      to
    );


    return url;
  }


  /* ==========================================================
     FETCH PALTRACK DATA
     ========================================================== */

  async function refresh() {

    const from =
      getDate(
        'paltrackFrom'
      );


    const to =
      getDate(
        'paltrackTo'
      );


    /*
     * ----------------------------------------------------------
     * VALIDATE DATES
     * ----------------------------------------------------------
     */

    if (!from || !to) {

      updateStatus(
        'Select a From and To date before refreshing Paltrack.',
        'error'
      );

      return [];
    }


    /*
     * Make sure From is not after To.
     */

    if (from > to) {

      updateStatus(
        'The From date cannot be after the To date.',
        'error'
      );

      return [];
    }


    setRefreshButtonLoading(
      true
    );


    updateStatus(
      'Loading Paltrack data…',
      'loading'
    );


    try {

      /*
       * --------------------------------------------------------
       * CREATE REQUEST URL
       * --------------------------------------------------------
       */

      const url =
        buildApiUrl(
          from,
          to
        );


      console.log(
        '[Paltrack] Request:',
        url.toString()
      );


      /*
       * --------------------------------------------------------
       * API REQUEST
       * --------------------------------------------------------
       */

      const response =
        await fetch(
          url.toString(),
          {
            method: 'GET',

            headers: {
              'Accept':
                'application/json'
            },

            cache:
              'no-store'
          }
        );


      /*
       * --------------------------------------------------------
       * HTTP ERROR
       * --------------------------------------------------------
       */

      if (!response.ok) {

        throw new Error(
          `Paltrack API returned HTTP ${response.status}`
        );
      }


      /*
       * --------------------------------------------------------
       * READ RESPONSE
       * --------------------------------------------------------
       */

      const payload =
        await response.json();


      console.log(
        '[Paltrack] Raw response:',
        payload
      );


      /*
       * --------------------------------------------------------
       * NORMALIZE RESPONSE
       * --------------------------------------------------------
       */

      const rawRows =
        normaliseResponse(
          payload
        );


      const rows =
        normaliseRows(
          rawRows
        );


      console.log(
        `[Paltrack] Loaded ${rows.length} normalized records.`
      );


      /*
       * --------------------------------------------------------
       * SAVE GLOBAL DATA
       * --------------------------------------------------------
       */

      window.paltrackData =
        rows;


      /*
       * --------------------------------------------------------
       * TELL PACKING-MATERIAL.HTML
       * --------------------------------------------------------
       */

      if (
        typeof window
          .paltrackRefreshComplete ===
        'function'
      ) {

        window
          .paltrackRefreshComplete(
            rows
          );

      } else {

        /*
         * If the callback isn't available yet,
         * still try the standard UI functions.
         */

        if (
          typeof window
            .populatePaltrackFilters ===
          'function'
        ) {

          window
            .populatePaltrackFilters();
        }


        if (
          typeof window
            .updatePaltrackSummary ===
          'function'
        ) {

          window
            .updatePaltrackSummary();
        }


        if (
          typeof window
            .updatePaltrackDeductionPreview ===
          'function'
        ) {

          window
            .updatePaltrackDeductionPreview();
        }
      }


      /*
       * --------------------------------------------------------
       * STATUS
       * --------------------------------------------------------
       */

      updateStatus(
        `${rows.length.toLocaleString()} Paltrack records loaded for ${from} → ${to}.`,
        'success'
      );


      /*
       * --------------------------------------------------------
       * RETURN DATA
       * --------------------------------------------------------
       */

      return rows;

    } catch (error) {

      /*
       * --------------------------------------------------------
       * ERROR HANDLING
       * --------------------------------------------------------
       */

      console.error(
        '[Paltrack] Refresh failed:',
        error
      );


      window.paltrackData =
        [];


      /*
       * Tell the packing-material page
       * that no usable data was loaded.
       */

      if (
        typeof window
          .paltrackRefreshComplete ===
        'function'
      ) {

        window
          .paltrackRefreshComplete(
            []
          );
      }


      updateStatus(
        `Paltrack load failed: ${error.message}`,
        'error'
      );


      return [];

    } finally {

      setRefreshButtonLoading(
        false
      );
    }
  }


  /* ==========================================================
     GLOBAL REFRESH FUNCTION
     ========================================================== */

  window.paltrackRefresh =
    refresh;


  /* ==========================================================
     DEBUG / TEST FUNCTION
     ========================================================== */

  window.getPaltrackData =
    function () {

      return Array.isArray(
        window.paltrackData
      )
        ? window.paltrackData
        : [];
    };


  /* ==========================================================
     DEBUG API INFORMATION
     ========================================================== */

  window.getPaltrackApiUrl =
    function () {

      return API_URL;
    };


  /* ==========================================================
     DOM READY
     ========================================================== */

  document.addEventListener(
    'DOMContentLoaded',
    function () {

      /*
       * Give packing-material.html time to
       * initialise its Paltrack controls.
       */

      window.setTimeout(
        function () {

          /*
           * Only automatically load if the
           * date fields exist.
           */

          const from =
            document.getElementById(
              'paltrackFrom'
            );

          const to =
            document.getElementById(
              'paltrackTo'
            );


          if (
            from &&
            to
          ) {

            refresh();
          }

        },
        100
      );

    }
  );


  /* ==========================================================
     OPTIONAL REFRESH BUTTON SUPPORT
     ========================================================== */

  document.addEventListener(
    'click',
    function (event) {

      const target =
        event.target;


      if (
        !target ||
        target.id !==
          'paltrackRefreshBtn'
      ) {
        return;
      }


      /*
       * packing-material.html already has
       * a refresh handler in the current build.
       *
       * This listener only exists as a fallback.
       *
       * Prevent duplicate calls if the page
       * already handles the event.
       */

      if (
        target.dataset
          .paltrackHandled ===
        'true'
      ) {
        return;
      }

      target.dataset
        .paltrackHandled =
        'true';


      refresh();

    }
  );


  /* ==========================================================
     INITIAL GLOBAL STATE
     ========================================================== */

  window.paltrackData =
    Array.isArray(
      window.paltrackData
    )
      ? window.paltrackData
      : [];


  console.log(
    '[Paltrack] paltrack.js initialized.',
    {
      apiUrl: API_URL
    }
  );

})();