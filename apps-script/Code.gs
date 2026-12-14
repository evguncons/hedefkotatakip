/**
 * HEDEF AVM - ŞUBE GECİKME TAHSİLAT TAKİP SİSTEMİ
 * Oran = Yapılan Tahsilat / Gecikmiş Bakiye. Kodda "kota" adı gecikmiş bakiyeyi ifade eder.
 * Google Apps Script Backend (Code.gs)
 */

// Google E-Tablonuzun ID'si
const SPREADSHEET_ID = "1m9w7GNPNjC5unWbxkt2xYS9V_COkDDEjy8aNwsD5PkM";
// Şifreler kodda tutulmaz (depo herkese açık). Yönetici şifresi SİSTEM_AYARLAR sayfasındaki
// ADMIN_PASSWORD satırından okunur; satır yoksa Script Properties > ADMIN_PASSWORD kullanılır.
const SETTINGS_SHEET_NAME = "SİSTEM_AYARLAR";
const LOGS_SHEET_NAME = "GİRİŞ_LOGLARI";
const PROGRESS_SHEET_NAME = "_GÜNLÜK_İLERLEME";
// Verilerin girildiği Google Sheets'in kimliği Script Properties'te tutulur: depo herkese açık olduğu
// için bağlantı koda yazılmaz, yönetici panelindeki "Sheets" bölümünden kaydedilir.
const SOURCE_ID_PROPERTY = "SOURCE_SPREADSHEET_ID";
const SOURCE_SHEET_NAME = "Sonuç";
const MONTH_NAMES = ["OCAK", "ŞUBAT", "MART", "NİSAN", "MAYIS", "HAZİRAN", "TEMMUZ", "AĞUSTOS", "EYLÜL", "EKİM", "KASIM", "ARALIK"];
const MONTH_SHEET_HEADER = ["Mağaza Adı", "Gecikmiş Bakiye", "Yapılan Tahsilat", "Oran"];


/**
 * Gerçek şube adı olup olmadığını doğrular (GENEL TOPLAM, başlık, ayırıcı vb. eler)
 */
const OFFICIAL_HEDEF_BRANCHES = [
  "PAŞABAHÇE", "KAVACIK", "YENİDOĞAN", "ÇEKMEKÖY", "SULTANBEYLİ",
  "KÖRFEZ", "İZMİT", "DERİNCE", "GÖLCÜK", "İNEGÖL", "ÇAYIROVA", "GEBZE", "DÜZCE"
];

function isRealBranch(item) {
  if (!item) return false;
  const name = typeof item === 'object' ? (item.name || item.branch || '') : item;
  const str = name.toString().trim();
  if (str.length < 2) return false;
  if (/^[-_*#=~]+/.test(str)) return false;
  const norm = str.toLocaleLowerCase('tr-TR').replace(/ı/g, 'i');
  if (norm.includes('toplam') || norm.includes('total')) return false;
  if (norm.includes('sifre')) return false;
  if (norm.includes('ayar') || norm.includes('admin')) return false;
  if (norm.includes('seciniz')) return false;
  return true;
}

function getCurrentMonthYearStr() {
  const months = [
    "OCAK", "ŞUBAT", "MART", "NİSAN", "MAYIS", "HAZİRAN",
    "TEMMUZ", "AĞUSTOS", "EYLÜL", "EKİM", "KASIM", "ARALIK"
  ];
  const now = new Date();
  return months[now.getMonth()] + " " + now.getFullYear();
}

function getFormattedDateTime(dateObj) {
  const d = dateObj || new Date();
  return Utilities.formatDate(d, "GMT+3", "dd.MM.yyyy HH:mm");
}

function getSheetSafe(ss, targetName) {
  if (!ss || !targetName) return null;
  const direct = ss.getSheetByName(targetName);
  if (direct) return direct;
  
  const norm = (s) => (s || "").toString().trim().replace(/İ/g, "i").replace(/I/g, "ı").toLocaleLowerCase('tr-TR');
  const targetNorm = norm(targetName);
  
  const sheets = ss.getSheets();
  for (let i = 0; i < sheets.length; i++) {
    if (norm(sheets[i].getName()) === targetNorm) {
      return sheets[i];
    }
  }
  return null;
}

function getSpreadsheet() {
  let ss = null;

  if (SPREADSHEET_ID && SPREADSHEET_ID.trim() !== "") {
    try {
      ss = SpreadsheetApp.openById(SPREADSHEET_ID.trim());
      return ss;
    } catch (e) {
      Logger.log("SPREADSHEET_ID ile açılamadı: " + e.message);
    }
  }

  try {
    ss = SpreadsheetApp.getActiveSpreadsheet();
    if (ss) return ss;
  } catch (e) {}

  const scriptProperties = PropertiesService.getScriptProperties();
  const savedId = scriptProperties.getProperty("ACTIVE_SPREADSHEET_ID");
  if (savedId) {
    try {
      ss = SpreadsheetApp.openById(savedId);
      if (ss) return ss;
    } catch (e) {}
  }

  try {
    ss = SpreadsheetApp.create("Hedef AVM - Kota Takip Sistemi");
    scriptProperties.setProperty("ACTIVE_SPREADSHEET_ID", ss.getId());
    setupInitialSheets(ss);
    return ss;
  } catch (e) {
    throw new Error("E-Tablo oluşturulamadı veya açılamadı: " + e.message);
  }
}

function createJsonResponse(data) {
  return ContentService.createTextOutput(JSON.stringify(data))
    .setMimeType(ContentService.MimeType.JSON);
}

function doGet(e) {
  try {
    const params = e ? e.parameter || {} : {};
    const action = params.action || "ping";
    if (action === "getBranches") return createJsonResponse(getStartupMetadata());
    const ss = getSpreadsheet();
    ensureSystemSheets(ss);

    if (action === "ping" || action === "info") {
      return createJsonResponse({ 
        success: true, 
        message: "Hedef AVM Kota Takip API Aktif", 
        currentMonth: getCurrentMonthYearStr(),
        timestamp: getFormattedDateTime(),
        spreadsheetId: ss.getId(),
        spreadsheetName: ss.getName(),
        spreadsheetUrl: ss.getUrl(),
        sheetNames: ss.getSheets().map(s => s.getName())
      });
    }

    if (action === "getMonths") {
      const months = getAvailableMonths(ss);
      return createJsonResponse({ 
        success: true, 
        months: months, 
        currentMonth: getCurrentMonthYearStr() 
      });
    }

    if (action === "getBranchLogs" || action === "getLogs") {
      const logsData = getBranchLoginLogs(ss);
      return createJsonResponse({ 
        success: true, 
        logs: logsData.logs, 
        lastLogins: logsData.lastLogins 
      });
    }

    return createJsonResponse({ success: false, error: "Geçersiz GET aksiyonu: " + action });
  } catch (err) {
    return createJsonResponse({ success: false, error: err.toString() });
  }
}

function doPost(e) {
  try {
    let payload = {};
    if (e && e.postData && e.postData.contents) {
      try {
        payload = JSON.parse(e.postData.contents);
      } catch (parseErr) {
        payload = e.parameter || {};
      }
    } else if (e && e.parameter) {
      payload = e.parameter;
    }

    const action = payload.action;
    const ss = getSpreadsheet();
    ensureSystemSheets(ss);

    if (action === "ping" || action === "info") {
      return createJsonResponse({ 
        success: true, 
        message: "Hedef AVM Kota Takip API Aktif", 
        currentMonth: getCurrentMonthYearStr(),
        timestamp: getFormattedDateTime(),
        spreadsheetId: ss.getId(),
        spreadsheetName: ss.getName(),
        spreadsheetUrl: ss.getUrl(),
        sheetNames: ss.getSheets().map(s => s.getName())
      });
    }

    // Hem adminPassword hem password hem oldPassword parametrelerini destekle
    const adminPass = (payload.adminPassword || payload.password || payload.oldPassword || "").toString().trim();

    // 1. ŞUBE GİRİŞİ (SİSTEM_AYARLAR sayfasındaki şifreyi kontrol eder)
    if (action === "branchLogin") {
      const branchName = (payload.branchName || "").toString().trim();
      const password = (payload.password || payload.branchPassword || "").toString().trim();
      const month = (payload.month || getCurrentMonthYearStr()).toString().trim();

      if (!branchName || !password) {
        return createJsonResponse({ success: false, error: "Şube adı ve şifre zorunludur." });
      }

      const isValid = verifyBranchPassword(ss, branchName, password);
      if (!isValid) {
        return createJsonResponse({ success: false, error: "Girdiğiniz şube şifresi hatalıdır." });
      }

      syncFromSource(ss);
      const allBranches = getAllBranchesDataForMonth(ss, month).branches;
      const norm = (s) => s.trim().replace(/İ/g, "i").replace(/I/g, "ı").toLocaleLowerCase("tr-TR");
      const target = norm(branchName);
      const rankIndex = allBranches.findIndex(b => norm(b.name) === target);
      const branchData = allBranches[rankIndex];
      if (!branchData) {
        return createJsonResponse({ 
          success: false, 
          error: month + " dönemi için henüz '" + branchName + "' şubesine ait veri yüklenmemiştir." 
        });
      }

      recordBranchLoginLog(ss, branchName, month);

      return createJsonResponse({
        success: true,
        branch: branchName,
        month: month,
        oran: branchData.oran,
        rank: rankIndex + 1,
        totalBranches: allBranches.length,
        lastUpdated: getFormattedDateTime()
      });
    }

    // 2. YÖNETİCİ GİRİŞİ
    if (action === "adminLogin") {
      const isAdminValid = verifyAdminPassword(ss, adminPass);
      if (!isAdminValid) {
        return createJsonResponse({ success: false, error: "Yönetici şifresi hatalıdır." });
      }

      const month = (payload.month || getCurrentMonthYearStr()).toString().trim();
      const source = syncFromSource(ss);
      const monthData = getAllBranchesDataForMonth(ss, month);
      const logsData = getBranchLoginLogs(ss);
      const passwords = getAllBranchPasswords(ss);

      return createJsonResponse({ 
        success: true, 
        message: "Yönetici girişi başarılı.",
        month: month,
        currentMonth: getCurrentMonthYearStr(),
        branches: monthData.branches,
        totals: monthData.totals,
        progress: getDailyProgress(ss, month),
        source: source,
        passwords: passwords,
        logs: logsData.logs,
        lastLogins: logsData.lastLogins
      });
    }

    // LOGLARI ÇEK (getLogs veya getBranchLogs)
    if (action === "getLogs" || action === "getBranchLogs") {
      const logsData = getBranchLoginLogs(ss);
      return createJsonResponse({ 
        success: true, 
        logs: logsData.logs, 
        lastLogins: logsData.lastLogins 
      });
    }

    // LOGLARI TEMİZLE / SIFIRLA
    if (action === "clearLogs") {
      if (!verifyAdminPassword(ss, adminPass)) {
        return createJsonResponse({ success: false, error: "Yetkisiz erişim." });
      }

      const logSheet = getSheetSafe(ss, LOGS_SHEET_NAME);
      if (logSheet) {
        const lastRow = logSheet.getLastRow();
        if (lastRow > 1) {
          logSheet.getRange(2, 1, lastRow - 1, Math.max(4, logSheet.getLastColumn())).clearContent();
        }
      }
      return createJsonResponse({ success: true, message: "Giriş logları başarıyla temizlendi." });
    }

    // 3. YÖNETİCİ VERİLERİNİ ÇEK
    if (action === "getAdminData") {
      if (!verifyAdminPassword(ss, adminPass)) {
        return createJsonResponse({ success: false, error: "Yetkisiz erişim. Yönetici şifresi geçersiz." });
      }

      const month = (payload.month || getCurrentMonthYearStr()).toString().trim();
      const source = syncFromSource(ss);
      const monthData = getAllBranchesDataForMonth(ss, month);
      const logsData = getBranchLoginLogs(ss);
      const passwords = getAllBranchPasswords(ss);

      return createJsonResponse({
        success: true,
        month: month,
        currentMonth: getCurrentMonthYearStr(),
        branches: monthData.branches,
        totals: monthData.totals,
        progress: getDailyProgress(ss, month),
        source: source,
        passwords: passwords,
        logs: logsData.logs,
        lastLogins: logsData.lastLogins
      });
    }

    // 4. VERİLERİN OKUNACAĞI GOOGLE SHEETS'İ BAĞLA
    if (action === "connectSource") {
      if (!verifyAdminPassword(ss, adminPass)) {
        return createJsonResponse({ success: false, error: "Yetkisiz erişim. Yönetici şifresi geçersiz." });
      }

      const id = extractSpreadsheetId(payload.url);
      if (!id) {
        return createJsonResponse({ success: false, error: "Geçerli bir Google Sheets bağlantısı yapıştırın." });
      }
      readSource(id); // Okunamayan bir dosya kaydedilmez; hata mesajı kullanıcıya döner.
      PropertiesService.getScriptProperties().setProperty(SOURCE_ID_PROPERTY, id);
      const source = syncFromSource(ss);
      invalidateStartupMetadata();
      return createJsonResponse({ success: true, source: source });
    }

    // 5. ŞUBE ŞİFRELERİNİ LİSTELE (SİSTEM_AYARLAR sayfasından çeker)
    if (action === "getBranchPasswords") {
      if (!verifyAdminPassword(ss, adminPass)) {
        return createJsonResponse({ success: false, error: "Yetkisiz erişim." });
      }

      const passwords = getAllBranchPasswords(ss);
      return createJsonResponse({ success: true, passwords: passwords });
    }

    // 6. TEK ŞUBE ŞİFRESİNİ GÜNCELLE
    if (action === "updateBranchPassword") {
      if (!verifyAdminPassword(ss, adminPass)) {
        return createJsonResponse({ success: false, error: "Yetkisiz erişim." });
      }

      const branchName = (payload.branchName || "").toString().trim();
      const newPassword = (payload.newPassword || "").toString().trim();

      if (!branchName || !newPassword) {
        return createJsonResponse({ success: false, error: "Şube adı ve yeni şifre belirtilmelidir." });
      }

      updateSingleBranchPassword(ss, branchName, newPassword);
      invalidateStartupMetadata();
      return createJsonResponse({ 
        success: true, 
        message: branchName + " şubesinin şifresi başarıyla güncellendi." 
      });
    }

    // 7. YÖNETİCİ ŞİFRESİNİ GÜNCELLE
    if (action === "updateAdminPassword" || action === "changeAdminPassword") {
      if (!verifyAdminPassword(ss, adminPass)) {
        return createJsonResponse({ success: false, error: "Mevcut yönetici şifresi hatalı." });
      }

      const newAdminPassword = (payload.newAdminPassword || payload.newPassword || "").toString().trim();
      if (!newAdminPassword || newAdminPassword.length < 4) {
        return createJsonResponse({ success: false, error: "Yeni yönetici şifresi en az 4 karakter olmalıdır." });
      }

      setAdminPassword(ss, newAdminPassword);
      return createJsonResponse({ success: true, message: "Yönetici şifresi başarıyla değiştirildi." });
    }

    return createJsonResponse({ success: false, error: "Geçersiz POST aksiyonu: " + action });
  } catch (err) {
    return createJsonResponse({ success: false, error: err.toString() });
  }
}

function setupInitialSheets(ss) {
  ensureSystemSheets(ss);
  
  const currentMonth = getCurrentMonthYearStr();
  let monthSheet = getSheetSafe(ss, currentMonth);
  if (!monthSheet) {
    monthSheet = ss.insertSheet(currentMonth);
    monthSheet.getRange(1, 1, 1, 4).setValues([MONTH_SHEET_HEADER]);
    monthSheet.getRange(1, 1, 1, 4).setFontWeight("bold").setBackground("#f1f5f9");
    
    const sampleRows = [
      ["PAŞABAHÇE", 2500000, 125000, 5.0],
      ["KAVACIK", 2800000, 168000, 6.0],
      ["YENİDOĞAN", 2200000, 88000, 4.0],
      ["ÇEKMEKÖY", 3100000, 217000, 7.0],
      ["SULTANBEYLİ", 3500000, 280000, 8.0],
      ["KÖRFEZ", 2400000, 120000, 5.0],
      ["İZMİT", 4000000, 360000, 9.0],
      ["DERİNCE", 3374798, 41562, 1.23],
      ["GÖLCÜK", 2600000, 156000, 6.0],
      ["İNEGÖL", 2900000, 203000, 7.0],
      ["ÇAYIROVA", 2700000, 135000, 5.0],
      ["GEBZE", 4200000, 420000, 10.0],
      ["DÜZCE", 2300000, 92000, 4.0]
    ];
    monthSheet.getRange(2, 1, sampleRows.length, 4).setValues(sampleRows);
  }
}

function ensureSystemSheets(ss) {
  let settingsSheet = getSheetSafe(ss, SETTINGS_SHEET_NAME);
  if (!settingsSheet) {
    settingsSheet = ss.insertSheet(SETTINGS_SHEET_NAME);
    settingsSheet.getRange(1, 1, 1, 2).setValues([["Ayar Adı / Şube Adı", "Değer / Şifre"]]);
    settingsSheet.getRange(1, 1, 1, 2).setFontWeight("bold").setBackground("#e2e8f0");

    // Yeni kurulumda şifreler rastgele üretilir; yönetici panelinden değiştirilebilir.
    const initialRows = [["ADMIN_PASSWORD", getScriptAdminPassword() || generatePin(10)]]
      .concat(OFFICIAL_HEDEF_BRANCHES.map(name => [name, generatePin(6)]));
    const range = settingsSheet.getRange(2, 1, initialRows.length, 2);
    range.setNumberFormat("@");
    range.setValues(initialRows);
  }

  ensureLogsSheet(ss);
}

function ensureLogsSheet(ss) {
  let logSheet = getSheetSafe(ss, LOGS_SHEET_NAME);
  if (!logSheet) {
    logSheet = ss.insertSheet(LOGS_SHEET_NAME);
    logSheet.getRange(1, 1, 1, 4).setValues([["Giriş Tarihi & Saati", "Giriş Yapan Şube", "Görüntülenen Dönem", "Durum"]]);
    logSheet.getRange(1, 1, 1, 4).setFontWeight("bold").setBackground("#f8fafc");
    logSheet.setFrozenRows(1);
    logSheet.setColumnWidth(1, 180);
    logSheet.setColumnWidth(2, 160);
    logSheet.setColumnWidth(3, 150);
    logSheet.setColumnWidth(4, 130);
  }
  return logSheet;
}

function recordBranchLoginLog(ss, branchName, month) {
  try {
    const logSheet = ensureLogsSheet(ss);
    const formattedTime = getFormattedDateTime();
    const lastRow = logSheet.getLastRow();
    const newRange = logSheet.getRange(lastRow + 1, 1, 1, 4);
    newRange.setNumberFormat("@");
    newRange.setValues([[formattedTime, branchName, month, "Başarılı Giriş"]]);
  } catch (err) {
    Logger.log("Log kayıt hatası: " + err.message);
  }
}

function getBranchLoginLogs(ss) {
  const logSheet = getSheetSafe(ss, LOGS_SHEET_NAME);
  if (!logSheet) {
    return { logs: [], lastLogins: {} };
  }

  const lastRow = logSheet.getLastRow();
  const lastCol = Math.max(4, logSheet.getLastColumn());
  if (lastRow <= 1) {
    return { logs: [], lastLogins: {} };
  }

  const allData = logSheet.getRange(1, 1, lastRow, lastCol).getValues();
  const header = allData[0].map(h => (h || "").toString().trim().replace(/İ/g, "i").replace(/I/g, "ı").toLocaleLowerCase('tr-TR'));

  let dateCol = header.findIndex(h => h.includes("tarih") || h.includes("zaman") || h.includes("saat") || h.includes("date"));
  let branchCol = header.findIndex(h => h.includes("şube") || h.includes("sube") || h.includes("mağaza") || h.includes("magaza") || h.includes("branch"));
  let monthCol = header.findIndex(h => h.includes("dönem") || h.includes("donem") || h.includes("ay") || h.includes("month"));
  let statusCol = header.findIndex(h => h.includes("durum") || h.includes("status"));

  if (dateCol === -1) dateCol = 0;
  if (branchCol === -1) branchCol = 1;
  if (monthCol === -1) monthCol = 2;
  if (statusCol === -1) statusCol = 3;

  const logs = [];
  const lastLogins = {};

  // En son kayıtlardan geriye doğru tara
  for (let i = allData.length - 1; i >= 1; i--) {
    const row = allData[i];
    let rawDate = row[dateCol];
    let dateStr = "";

    if (rawDate instanceof Date) {
      dateStr = Utilities.formatDate(rawDate, "GMT+3", "dd.MM.yyyy HH:mm");
    } else if (rawDate) {
      dateStr = rawDate.toString().trim();
      if (dateStr.indexOf("GMT") !== -1 || dateStr.length > 25) {
        try {
          const parsed = new Date(dateStr);
          if (!isNaN(parsed.getTime())) {
            dateStr = Utilities.formatDate(parsed, "GMT+3", "dd.MM.yyyy HH:mm");
          }
        } catch (e) {}
      }
    }

    const branch = row[branchCol] ? row[branchCol].toString().trim() : "";
    if (!branch) continue;

    let month = row[monthCol] ? row[monthCol].toString().trim() : "";
    if (month.indexOf("GMT") !== -1 || month.length > 25) {
      try {
        const parsedM = new Date(month);
        if (!isNaN(parsedM.getTime())) {
          const mNames = ["OCAK","ŞUBAT","MART","NİSAN","MAYIS","HAZİRAN","TEMMUZ","AĞUSTOS","EYLÜL","EKİM","KASIM","ARALIK"];
          month = mNames[parsedM.getMonth()] + " " + parsedM.getFullYear();
        }
      } catch (e) {}
    }

    const status = row[statusCol] ? row[statusCol].toString().trim() : "Başarılı Giriş";

    logs.push({
      dateTime: dateStr,
      branch: branch,
      month: month,
      status: status
    });

    // Hem orijinal adı, hem büyük harf Türkçe adını sakla
    if (!lastLogins[branch]) {
      lastLogins[branch] = dateStr;
    }
    const upperKey = branch.toLocaleUpperCase('tr-TR');
    if (!lastLogins[upperKey]) {
      lastLogins[upperKey] = dateStr;
    }
  }

  return {
    logs: logs.slice(0, 300),
    lastLogins: lastLogins
  };
}

function getAllBranchesDataForMonth(ss, monthName) {
  const sheet = getSheetSafe(ss, monthName);
  const emptyResult = { branches: [], totals: { name: "GENEL TOPLAM", kota: 0, tahsilat: 0, oran: 0 } };
  if (!sheet) return emptyResult;

  const lastRow = sheet.getLastRow();
  if (lastRow <= 1) return emptyResult;

  const data = sheet.getRange(1, 1, lastRow, Math.max(4, sheet.getLastColumn())).getValues();
  const header = data[0].map(h => (h || "").toString().trim().replace(/İ/g, "i").replace(/I/g, "ı").toLocaleLowerCase('tr-TR'));

  let branchCol = header.findIndex(h => h.includes("mağaza") || h.includes("magaza") || h.includes("şube") || h.includes("sube"));
  // Eski "kota" / "Net Peşinat Toplam" başlıklı sayfalar da okunur.
  let kotaCol = header.findIndex(h => h.includes("gecikmiş bakiye") || h.includes("kota"));
  let tahsilatCol = header.findIndex(h => isCollectionHeader(h));
  let oranCol = header.findIndex(h => h.includes("oran"));

  if (branchCol === -1) branchCol = 0;
  if (kotaCol === -1) kotaCol = 1;
  if (tahsilatCol === -1) tahsilatCol = 2;
  if (oranCol === -1) oranCol = 3;

  const branches = [];
  let sumKota = 0;
  let sumTahsilat = 0;
  let sheetTotalKota = 0;
  let sheetTotalTahsilat = 0;

  for (let i = 1; i < data.length; i++) {
    const rawName = (data[i][branchCol] || "").toString().trim();
    if (!rawName) continue;

    const kota = parseNumeric(data[i][kotaCol]);
    let tahsilat = parseNumeric(data[i][tahsilatCol]);

    // GENEL TOPLAM satırı ise
    const normName = rawName.toLocaleLowerCase('tr-TR').replace(/ı/g, 'i');
    if (normName.includes("toplam") || normName.includes("total")) {
      if (kota > 0) sheetTotalKota = kota;
      if (tahsilat > 0) sheetTotalTahsilat = tahsilat;
      continue;
    }

    // Gerçek şube değilse atla
    if (!isRealBranch(rawName)) continue;

    let oran = 0;
    if (kota > 0 && tahsilat !== 0) {
      oran = (tahsilat / kota) * 100;
    } else if (oranCol < data[i].length && data[i][oranCol] !== "" && data[i][oranCol] !== null) {
      oran = parseNumeric(data[i][oranCol]);
      if (oran > 0 && oran <= 1 && data[i][oranCol].toString().indexOf("%") === -1 && oran < 0.99) {
        oran = oran * 100;
      }
    }

    // Tahsilat 0 geldiyse ama kota ve oran varsa türet
    if (tahsilat <= 0 && kota > 0 && oran > 0) {
      tahsilat = (kota * oran) / 100;
    }

    sumKota += kota;
    sumTahsilat += tahsilat;

    branches.push({
      name: rawName,
      branch: rawName,
      oran: parseFloat(oran.toFixed(2))
    });
  }

  branches.sort((a, b) => b.oran - a.oran);

  const finalTotalKota = sheetTotalKota > 0 ? sheetTotalKota : sumKota;
  let finalTotalTahsilat = sheetTotalTahsilat > 0 ? sheetTotalTahsilat : sumTahsilat;
  if (finalTotalTahsilat <= 0 && sumTahsilat > 0) {
    finalTotalTahsilat = sumTahsilat;
  }

  let totalOran = 0;
  if (finalTotalKota > 0 && finalTotalTahsilat > 0) {
    totalOran = parseFloat(((finalTotalTahsilat / finalTotalKota) * 100).toFixed(2));
  } else if (branches.length > 0) {
    const validOrans = branches.map(b => b.oran).filter(o => o > 0);
    if (validOrans.length > 0) {
      totalOran = parseFloat((validOrans.reduce((a, b) => a + b, 0) / validOrans.length).toFixed(2));
    }
  }

  const totals = {
    name: "GENEL TOPLAM",
    kota: finalTotalKota,
    tahsilat: finalTotalTahsilat,
    oran: totalOran
  };

  return {
    branches: branches,
    totals: totals
  };
}

function saveUploadedRowsToMonthSheet(ss, monthName, rows) {
  let sheet = getSheetSafe(ss, monthName);
  if (!sheet) {
    sheet = ss.insertSheet(monthName);
  } else {
    sheet.clearContents();
  }

  sheet.getRange(1, 1, 1, 4).setValues([MONTH_SHEET_HEADER]);
  sheet.getRange(1, 1, 1, 4).setFontWeight("bold").setBackground("#f1f5f9");

  const formattedRows = [];
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const bName = (r.branch || r.name || r["Mağaza Adı"] || "").toString().trim();
    if (!bName) continue;

    const kota = parseNumeric(r.kota || r.target);
    // Eski istemcilerden gelen "pesinat" alanı da kabul edilir.
    const tahsilat = parseNumeric(r.tahsilat ?? r.gecikmeTahsilat ?? r["Gecikme Tahsilat Toplam"] ?? r.pesinat ?? r.netPesinat ?? r.achieved ?? r["Net Peşinat Toplam"]);
    let oran = 0;

    if (r.oran !== undefined && r.oran !== null && r.oran !== "") {
      oran = parseNumeric(r.oran);
    } else if (kota > 0) {
      oran = parseFloat(((tahsilat / kota) * 100).toFixed(2));
    }

    formattedRows.push([bName, kota, tahsilat, oran]);
  }

  if (formattedRows.length > 0) {
    sheet.getRange(2, 1, formattedRows.length, 4).setValues(formattedRows);
  }

  return formattedRows.length;
}

function extractSpreadsheetId(url) {
  const text = (url || "").toString().trim();
  const match = text.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]{20,})/) || text.match(/^([a-zA-Z0-9_-]{20,})$/);
  return match ? match[1] : "";
}

/**
 * "Taksit Analiz Kümülasyonu" taslağındaki Sonuç sayfasını okur.
 * Eksik veya hatalı hücre varsa hata fırlatır; böylece yarım veri şubelere yansımaz.
 */
function readSource(id) {
  let book;
  try {
    book = SpreadsheetApp.openById(id);
  } catch (e) {
    throw new Error("Google Sheets dosyası açılamadı. Dosyanın, sistemi çalıştıran Google hesabıyla paylaşıldığını kontrol edin.");
  }
  const sheet = getSheetSafe(book, SOURCE_SHEET_NAME);
  if (!sheet) throw new Error("Dosyada \"" + SOURCE_SHEET_NAME + "\" sayfası bulunamadı.");

  const table = sheet.getDataRange().getValues();
  const clean = c => (c === null || c === undefined ? "" : c).toString().replace(/İ/g, "i").replace(/I/g, "ı").toLocaleLowerCase("tr-TR").replace(/\s+/g, " ").trim();
  let headerRow = -1, kotaCol = -1, tahsilatCol = -1;
  for (let i = 0; i < Math.min(table.length, 10) && headerRow === -1; i++) {
    const headers = table[i].map(clean);
    kotaCol = headers.findIndex(h => h.includes("gecikmiş bakiye"));
    tahsilatCol = headers.findIndex(isCollectionHeader);
    if (kotaCol !== -1 && tahsilatCol !== -1) headerRow = i;
  }
  if (headerRow === -1) throw new Error("\"Gecikmiş Bakiye\" ve \"YAPILAN TAHSİLAT\" sütunları bulunamadı.");

  const title = table.slice(0, headerRow + 1).map(row => row.join(" ")).join(" ").toLocaleUpperCase("tr-TR");
  const period = title.match(new RegExp("(" + MONTH_NAMES.join("|") + ")\\s+(20\\d{2})"));
  if (!period) throw new Error("A1 başlığında dönem bulunamadı. Örnek: ARALIK 2026 GECİKME TAHSİL HEDEFİ");

  const rows = [];
  table.slice(headerRow + 1).forEach(row => {
    const branch = (row[0] || "").toString().trim().toLocaleUpperCase("tr-TR");
    if (!isRealBranch(branch) || row[kotaCol] === "") return;
    const kota = readAmount(row[kotaCol]);
    const tahsilat = readAmount(row[tahsilatCol]);
    if (kota === null || tahsilat === null) throw new Error(branch + " satırındaki tutar okunamadı.");
    if (kota <= 0) return;
    if (rows.some(r => r.branch === branch)) throw new Error(branch + " şubesi birden fazla satırda yazıyor.");
    rows.push({ branch: branch, kota: kota, tahsilat: tahsilat });
  });
  if (!rows.length) throw new Error("Gecikmiş bakiyesi dolu şube satırı bulunamadı.");

  return { month: period[1] + " " + period[2], rows: rows, url: book.getUrl(), name: book.getName() };
}

// Sayı değilse (boş hücre, #REF! gibi formül hatası, yazı) null döner.
function readAmount(value) {
  if (typeof value === "number") return isFinite(value) ? value : null;
  const text = (value || "").toString().trim();
  return /^-?[\d.,\s]+(₺|TL)?$/i.test(text) && /\d/.test(text) ? parseNumeric(text) : null;
}

/**
 * Bağlı Sheets'i okur; tutarlar değiştiyse dönem sayfasını ve günlük geçmişi günceller.
 * Okuma başarısız olursa son sağlam veri görünmeye devam eder, hata yönetici paneline döner.
 */
function syncFromSource(ss) {
  const id = PropertiesService.getScriptProperties().getProperty(SOURCE_ID_PROPERTY);
  if (!id) return { connected: false };
  const result = { connected: true, url: "https://docs.google.com/spreadsheets/d/" + id + "/edit" };
  try {
    const source = readSource(id);
    result.url = source.url;
    result.name = source.name;
    result.month = source.month;
    result.branchCount = source.rows.length;
    if (!sourceMatchesMonthSheet(ss, source)) {
      saveUploadedRowsWithProgress(ss, source.month, source.rows);
      invalidateStartupMetadata();
    }
  } catch (err) {
    result.error = err.message || err.toString();
  }
  return result;
}

function sourceMatchesMonthSheet(ss, source) {
  const sheet = getSheetSafe(ss, source.month);
  if (!sheet || sheet.getLastRow() !== source.rows.length + 1) return false;
  const saved = sheet.getRange(2, 1, source.rows.length, 3).getValues();
  const same = (a, b) => Math.abs(parseNumeric(a) - b) < 0.005;
  return source.rows.every((row, i) =>
    saved[i][0] === row.branch && same(saved[i][1], row.kota) && same(saved[i][2], row.tahsilat));
}

// Aynı günün önceki kaydını siler; geçmişte her gün için son durum kalır.
function removeEarlierSnapshotOfDay(sheet, firstRow, day, month) {
  if (firstRow <= 2) return;
  const above = sheet.getRange(2, 2, firstRow - 2, 2).getValues();
  let count = 0;
  while (count < above.length) {
    const row = above[above.length - 1 - count];
    if (String(row[0]) !== day || row[1] !== month) break;
    count++;
  }
  if (count) sheet.deleteRows(firstRow - count, count);
}

function startupCacheKey() {
  return "startup-metadata-v2:" + getCurrentMonthYearStr();
}

function ensureProgressSheet(ss) {
  let sheet = ss.getSheetByName(PROGRESS_SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(PROGRESS_SHEET_NAME);
    sheet.getRange(1, 1, 1, 6).setValues([[
      "Güncelleme Zamanı", "Tarih", "Dönem", "Şube", "Oran (%)", "Yükleme Kimliği"
    ]]).setFontWeight("bold");
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function saveUploadedRowsWithProgress(ss, month, rows) {
  // Eşzamanlı yüklemelerin ay verisini ve geçmişini birbirine karıştırmasını önle.
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  let monthSheet;
  let previousData;
  let progressSheet;
  let firstProgressRow;
  let historyRowCount = 0;
  try {
    if (month.startsWith("_") || [SETTINGS_SHEET_NAME, LOGS_SHEET_NAME].includes(month)) {
      throw new Error("Geçersiz dönem adı.");
    }
    if (!rows.some(row => isRealBranch(row.branch || row.name || row["Mağaza Adı"]))) {
      throw new Error("Kaydedilecek şube verisi bulunamadı.");
    }
    progressSheet = ensureProgressSheet(ss);
    firstProgressRow = progressSheet.getLastRow() + 1;
    monthSheet = getSheetSafe(ss, month);
    previousData = monthSheet ? monthSheet.getDataRange().getValues() : null;
    const savedCount = saveUploadedRowsToMonthSheet(ss, month, rows);
    const data = getAllBranchesDataForMonth(ss, month);
    const now = new Date();
    const updatedAt = Utilities.formatDate(now, "Europe/Istanbul", "dd.MM.yyyy HH:mm:ss");
    const day = Utilities.formatDate(now, "Europe/Istanbul", "yyyy-MM-dd");
    const batch = Utilities.getUuid();
    const entries = [...data.branches, { name: "GENEL TOPLAM", oran: data.totals.oran }];
    const historyRows = entries.map(branch => [
      updatedAt, day, month, branch.name, branch.oran, batch
    ]);
    historyRowCount = historyRows.length;
    const range = progressSheet.getRange(firstProgressRow, 1, historyRowCount, 6);
    range.setNumberFormat("@");
    range.setValues(historyRows);
    SpreadsheetApp.flush();
    try {
      removeEarlierSnapshotOfDay(progressSheet, firstProgressRow, day, month);
    } catch (cleanupErr) {
      Logger.log("Eski günlük kayıt silinemedi: " + cleanupErr.message);
    }
    return savedCount;
  } catch (err) {
    // Geçmiş yazılamazsa kullanıcıya başarısız bildirilen yüklemeyi geri al.
    if (previousData !== undefined) {
      const target = getSheetSafe(ss, month);
      if (target) {
        if (previousData) {
          target.clearContents();
          target.getRange(1, 1, previousData.length, previousData[0].length).setValues(previousData);
        } else {
          ss.deleteSheet(target);
        }
      }
    }
    if (progressSheet && historyRowCount) {
      progressSheet.getRange(firstProgressRow, 1, historyRowCount, 6).clearContent();
    }
    throw err;
  } finally {
    lock.releaseLock();
  }
}

function getDailyProgress(ss, month) {
  const sheet = ss.getSheetByName(PROGRESS_SHEET_NAME);
  if (!sheet || sheet.getLastRow() < 2) {
    return { lastUpdated: null, days: [] };
  }
  const rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, 6).getValues();
  const daily = new Map();
  // Aynı gün birden fazla yüklemede son yüklemenin tam anlık görüntüsünü kullan.
  rows.forEach(row => {
    if (row[2] !== month) return;
    const day = String(row[1]);
    const batch = String(row[5]);
    if (!daily.has(day) || daily.get(day).batch !== batch) {
      daily.set(day, { date: day, updatedAt: String(row[0]), batch, branches: [], totalOran: 0 });
    }
    const snapshot = daily.get(day);
    const oran = parseNumeric(row[4]);
    if (row[3] === "GENEL TOPLAM") snapshot.totalOran = oran;
    else snapshot.branches.push({ name: String(row[3]), oran });
  });
  const days = [...daily.values()].sort((a, b) => a.date.localeCompare(b.date));
  const latest = days[days.length - 1];
  return {
    lastUpdated: latest ? latest.updatedAt : null,
    days: days.map(({ batch, ...day }) => day)
  };
}

function getStartupMetadata() {
  const cache = CacheService.getScriptCache();
  const key = startupCacheKey();
  const cached = cache.get(key);
  if (cached) return JSON.parse(cached);

  const ss = getSpreadsheet();
  ensureSystemSheets(ss);
  const source = syncFromSource(ss);
  const sheets = ss.getSheets();
  const months = getAvailableMonths(ss, sheets);
  const data = {
    success: true,
    branches: getUniqueBranches(ss, sheets, months),
    months: months,
    // Yeni ay başladığında Sheets hâlâ önceki dönemdeyse o dönem açılır.
    activeMonth: source.month || getCurrentMonthYearStr(),
    currentMonth: getCurrentMonthYearStr()
  };
  const serialized = JSON.stringify(data);
  // CacheService sınırının altında kalan genel listeleri sakla.
  if (serialized.length < 25000) cache.put(key, serialized, 60);
  return data;
}

function invalidateStartupMetadata() {
  SpreadsheetApp.flush();
  CacheService.getScriptCache().remove(startupCacheKey());
}

function getAvailableMonths(ss, sheets = ss.getSheets()) {
  const months = [];

  for (let i = 0; i < sheets.length; i++) {
    const name = sheets[i].getName();
    if (name !== SETTINGS_SHEET_NAME && 
        name !== LOGS_SHEET_NAME && 
        !name.startsWith("_") &&
        name !== "Sayfa1" && 
        name !== "Sheet1") {
      months.push(name);
    }
  }

  const current = getCurrentMonthYearStr();
  if (months.indexOf(current) === -1) {
    months.unshift(current);
  }

  return months;
}

function getUniqueBranches(ss, sheets, months) {
  const branchSet = {};

  // 1. Resmi şubeleri baz al
  for (let i = 0; i < OFFICIAL_HEDEF_BRANCHES.length; i++) {
    branchSet[OFFICIAL_HEDEF_BRANCHES[i]] = true;
  }

  // 2. SİSTEM_AYARLAR'dan ekle
  const settingsSheet = getSheetSafe(ss, SETTINGS_SHEET_NAME);
  if (settingsSheet) {
    const lastRow = settingsSheet.getLastRow();
    if (lastRow > 1) {
      const data = settingsSheet.getRange(2, 1, lastRow - 1, 1).getValues();
      for (let i = 0; i < data.length; i++) {
        const val = (data[i][0] || "").toString().trim();
        if (isRealBranch(val)) {
          branchSet[val] = true;
        }
      }
    }
  }

  // 3. Ay sayfalarından ekle
  const sheetsByName = new Map(sheets.map(sheet => [sheet.getName(), sheet]));
  for (let m = 0; m < months.length; m++) {
    const sheet = sheetsByName.get(months[m]);
    if (sheet) {
      const lastRow = sheet.getLastRow();
      if (lastRow > 1) {
        const bData = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
        for (let i = 0; i < bData.length; i++) {
          const val = (bData[i][0] || "").toString().trim();
          if (isRealBranch(val)) {
            branchSet[val] = true;
          }
        }
      }
    }
  }

  return Object.keys(branchSet).sort((a, b) => a.localeCompare(b, 'tr'));
}

/**
 * Şube şifresini SİSTEM_AYARLAR sayfasından kontrol eder
 */
function verifyBranchPassword(ss, branchName, password) {
  const settingsSheet = getSheetSafe(ss, SETTINGS_SHEET_NAME);
  if (!settingsSheet) return false;

  const lastRow = settingsSheet.getLastRow();
  if (lastRow <= 1) return false;

  const data = settingsSheet.getRange(2, 1, lastRow - 1, 2).getValues();
  const norm = (s) => (s || "").toString().trim().replace(/İ/g, "i").replace(/I/g, "ı").toLocaleLowerCase('tr-TR');
  const targetName = norm(branchName);
  const targetPass = (password || "").toString().trim();

  for (let i = 0; i < data.length; i++) {
    const rowName = norm(data[i][0]);
    if (rowName === targetName) {
      const storedPass = (data[i][1] !== undefined && data[i][1] !== null ? data[i][1] : "").toString().trim();
      return storedPass === targetPass;
    }
  }

  return false;
}

/**
 * Yönetici şifresini doğrular (Varsayılan veya SİSTEM_AYARLAR sayfasındaki değer)
 */
function verifyAdminPassword(ss, password) {
  if (!password) return false;
  const cleanPass = password.toString().trim();

  const settingsSheet = getSheetSafe(ss, SETTINGS_SHEET_NAME);
  if (settingsSheet && settingsSheet.getLastRow() > 1) {
    const data = settingsSheet.getRange(2, 1, settingsSheet.getLastRow() - 1, 2).getValues();
    for (let i = 0; i < data.length; i++) {
      const key = (data[i][0] || "").toString().trim();
      if (key === "ADMIN_PASSWORD") {
        const stored = (data[i][1] !== undefined && data[i][1] !== null ? data[i][1] : "").toString().trim();
        return stored !== "" && stored === cleanPass;
      }
    }
  }

  // Sayfada ADMIN_PASSWORD satırı yoksa Script Properties'e bak.
  const fallback = getScriptAdminPassword();
  return !!fallback && fallback === cleanPass;
}

function getScriptAdminPassword() {
  return (PropertiesService.getScriptProperties().getProperty("ADMIN_PASSWORD") || "").trim();
}

function generatePin(length) {
  let pin = "";
  while (pin.length < length) pin += Math.floor(Math.random() * 10);
  return pin;
}

/**
 * SİSTEM_AYARLAR sayfasındaki tüm şube şifrelerini döner
 */
function getAllBranchPasswords(ss) {
  const settingsSheet = getSheetSafe(ss, SETTINGS_SHEET_NAME);
  if (!settingsSheet) return [];

  const lastRow = settingsSheet.getLastRow();
  if (lastRow <= 1) return [];

  const data = settingsSheet.getRange(2, 1, lastRow - 1, 2).getValues();
  const list = [];

  for (let i = 0; i < data.length; i++) {
    const key = (data[i][0] || "").toString().trim();
    if (isRealBranch(key)) {
      const val = (data[i][1] !== undefined && data[i][1] !== null ? data[i][1] : "").toString().trim();
      list.push({
        name: key,
        branch: key,
        password: val
      });
    }
  }

  return list;
}

function updateSingleBranchPassword(ss, branchName, newPassword) {
  const settingsSheet = getSheetSafe(ss, SETTINGS_SHEET_NAME);
  if (!settingsSheet) return;

  const lastRow = settingsSheet.getLastRow();
  const norm = (s) => (s || "").toString().trim().replace(/İ/g, "i").replace(/I/g, "ı").toLocaleLowerCase('tr-TR');
  const targetName = norm(branchName);

  if (lastRow > 1) {
    const data = settingsSheet.getRange(2, 1, lastRow - 1, 2).getValues();
    for (let i = 0; i < data.length; i++) {
      const rowName = norm(data[i][0]);
      if (rowName === targetName) {
        settingsSheet.getRange(i + 2, 2).setNumberFormat("@").setValue(newPassword.toString().trim());
        return;
      }
    }
  }

  const nextRow = lastRow + 1;
  settingsSheet.getRange(nextRow, 1, 1, 2).setNumberFormat("@").setValues([[branchName.trim(), newPassword.toString().trim()]]);
}

function setAdminPassword(ss, newAdminPassword) {
  const settingsSheet = getSheetSafe(ss, SETTINGS_SHEET_NAME);
  if (!settingsSheet) return;

  const lastRow = settingsSheet.getLastRow();
  if (lastRow > 1) {
    const data = settingsSheet.getRange(2, 1, lastRow - 1, 1).getValues();
    for (let i = 0; i < data.length; i++) {
      if ((data[i][0] || "").toString().trim() === "ADMIN_PASSWORD") {
        settingsSheet.getRange(i + 2, 2).setNumberFormat("@").setValue(newAdminPassword.toString().trim());
        return;
      }
    }
  }

  const nextRow = lastRow + 1;
  settingsSheet.getRange(nextRow, 1, 1, 2).setNumberFormat("@").setValues([["ADMIN_PASSWORD", newAdminPassword.toString().trim()]]);
}

/**
 * Tahsil edilen tutar sütununu tanır: "Yapılan Tahsilat", "Gecikme Tahsilat Toplam"
 * veya eski "Net Peşinat Toplam". Oran, hedef ve kota sütunları tahsilat sayılmaz.
 */
function isCollectionHeader(h) {
  if (!h || h.includes("kota") || h.includes("oran") || h.includes("hedef")) return false;
  return h.includes("tahsilat") || h.includes("peşinat") || h.includes("pesinat");
}

function parseNumeric(val) {
  if (val === null || val === undefined || val === "") return 0;
  if (typeof val === "number") return val;

  let str = val.toString().trim().replace(/[₺TLtl% ]/g, "");

  if (str.indexOf(",") !== -1 && str.indexOf(".") !== -1) {
    str = str.replace(/\./g, "").replace(",", ".");
  } else if (str.indexOf(",") !== -1) {
    str = str.replace(",", ".");
  } else if (str.indexOf(".") !== -1 && str.split(".").length > 2) {
    str = str.replace(/\./g, "");
  }

  const num = parseFloat(str);
  return isNaN(num) ? 0 : num;
}
