/**
 * Pure Serenity Therapy - simpan tempahan ke Google Sheets.
 * Tampal kod ini dalam Extensions > Apps Script (lihat docs/SETUP-SHEETS.md).
 */
var HEADERS = ["Masa","Nama","Telefon","Alamat","Jarak (km)","Pakej","Tarikh","Masa urut",
  "Sejarah kesihatan","Catatan","Harga pakej (RM)","Caj perjalanan","Deposit (RM)","Status"];

function clean_(v, max) {
  var s = String(v == null ? "" : v).trim().substring(0, max || 300);
  // elak formula injection dalam Sheets
  if (/^[=+\-@]/.test(s)) s = "'" + s;
  return s;
}

function doPost(e) {
  try {
    var d = JSON.parse(e.postData.contents);
    if (d.website) return out_({ok: true});               // honeypot (bot)
    if (!d.name || !d.phone) return out_({ok: false, error: "data tidak lengkap"});
    var sh = SpreadsheetApp.getActiveSpreadsheet().getSheets()[0];
    if (sh.getLastRow() === 0) {
      sh.appendRow(HEADERS);
      sh.setFrozenRows(1);
    }
    sh.appendRow([
      new Date(), clean_(d.name,100), clean_(d.phone,30), clean_(d.address,300), clean_(d.km,10),
      clean_(d.service,100), clean_(d.date,20), clean_(d.time,10),
      clean_(d.conditions,300), clean_(d.notes,500),
      clean_(d.price,10), clean_(d.travel,60), clean_(d.deposit,10), "Menunggu deposit"
    ]);
    return out_({ok: true});
  } catch (err) {
    return out_({ok: false, error: "ralat"});
  }
}

function doGet() { return out_({ok: true, service: "Pure Serenity Therapy bookings"}); }

function out_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
