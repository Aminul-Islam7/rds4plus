(() => {
  let sent = false;

  const trySend = async () => {
    if (sent) return;
    if (typeof jQuery === "undefined" || !jQuery.fn || !jQuery.fn.dataTable) return;

    const tables = jQuery.fn.dataTable.tables(true);
    if (!tables || !tables.length) return;

    const rawRows = jQuery(tables[0]).DataTable().rows().data().toArray();
    if (!rawRows || rawRows.length < 500) return;

    sent = true;
    const courses = rawRows.map((row) => ({
      Course: String(row[1] || "").trim(),
      Section: String(row[2] || "").trim(),
      Faculty: String(row[3] || "").trim(),
      Time: String(row[4] || "").trim(),
      Room: String(row[5] || "").trim(),
      Seats: String(row[6] || "").trim(),
      Semester: "",
      Prediction: "",
      Records: "",
    }));

    const bodyText = document.body.innerText || "";
    const sm = bodyText.match(/Offered Course List\s*(?:&mdash;|—)\s*([^\n\r]+)/i);
    const sy = bodyText.match(/Last Synced:\s*([^\n\r]+)/i);

    try {
      const res = await fetch("http://127.0.0.1:4321/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          courses,
          semester: sm ? sm[1].trim() : "",
          lastSynced: sy ? sy[1].trim() : "",
        }),
      });
      if (res.ok) {
        console.log(`[RDS4+ Sync] Sent ${courses.length} sections.`);
      }
    } catch {
      // Local sync listener not running; ignore silently
    }
  };

  const timer = setInterval(() => {
    if (sent) {
      clearInterval(timer);
      return;
    }
    trySend();
  }, 1000);

  setTimeout(() => clearInterval(timer), 30000);
})();
