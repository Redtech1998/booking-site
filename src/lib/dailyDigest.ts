import { Booking, StaffMember, StudioActivityLog } from "@/types";
import { sendZohoEmail } from "@/lib/zohoMail";
import { escapeHtml } from "@/lib/studioAuth";

export type DigestMode = "morning" | "evening";

export function getIstDateString(d = new Date()): string {
  // Shift UTC ms by +05:30 to get exact IST calendar YYYY-MM-DD
  const ist = new Date(d.getTime() + 5.5 * 3600 * 1000);
  const y = ist.getUTCFullYear();
  const m = String(ist.getUTCMonth() + 1).padStart(2, "0");
  const day = String(ist.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function getIstHourMinute(d = new Date()): { hour: number; minute: number; ymd: string } {
  const ist = new Date(d.getTime() + 5.5 * 3600 * 1000);
  return {
    hour: ist.getUTCHours(),
    minute: ist.getUTCMinutes(),
    ymd: getIstDateString(d),
  };
}

function renderTaskRowHtml(b: Booking, editorName?: string): string {
  const linkBadge = b.frameIoLink
    ? `<span style="color:#047857;font-weight:bold;">Preview Set</span>`
    : `<span style="color:#9A3412;">No Preview Link</span>`;
  return `<tr>
    <td style="padding:8px 10px;border-bottom:1px solid #ECE9E2;font-family:monospace;font-weight:bold;color:#6B2E4C;">${escapeHtml(b.code)}</td>
    <td style="padding:8px 10px;border-bottom:1px solid #ECE9E2;"><strong>${escapeHtml(b.coupleNames)}</strong><br/><span style="color:#6E6E73;font-size:11px;">${escapeHtml(b.studioOrClient)} · ${escapeHtml(b.packageType)}</span></td>
    <td style="padding:8px 10px;border-bottom:1px solid #ECE9E2;">${escapeHtml(editorName || "Unassigned")}</td>
    <td style="padding:8px 10px;border-bottom:1px solid #ECE9E2;font-family:monospace;">${escapeHtml(b.deliveryDate)}</td>
    <td style="padding:8px 10px;border-bottom:1px solid #ECE9E2;font-size:11px;">${escapeHtml(b.status)} · ${linkBadge}</td>
  </tr>`;
}

export async function dispatchDailyDigestEmails(params: {
  mode: DigestMode;
  bookings: Booking[];
  staff: StaffMember[];
  activities: StudioActivityLog[];
}): Promise<{
  mode: DigestMode;
  dateIst: string;
  sentCount: number;
  recipients: string[];
}> {
  const { mode, bookings, staff, activities } = params;
  const todayIst = getIstDateString();
  const activeBookings = bookings.filter((b) => b.status !== "delivered_done");

  const staffNameById = new Map(staff.map((s) => [s.id, s.name]));
  const todayActivities = activities.filter((a) => {
    if (!a.createdAt) return false;
    return getIstDateString(new Date(a.createdAt)) === todayIst;
  });

  const recipientsSent: string[] = [];

  // 1. Admin / Keyur Summary Email
  const adminEmail =
    process.env.ADMIN_ALERT_EMAIL ||
    staff.find((s) => s.isSuperAdmin || s.id === "s1")?.email ||
    "Keyur@rse-edit.com";

  const dueToday = activeBookings.filter((b) => b.deliveryDate === todayIst);
  const overdue = activeBookings.filter((b) => b.deliveryDate && b.deliveryDate < todayIst);
  const unassigned = activeBookings.filter((b) => !b.assignedTo);

  if (mode === "morning") {
    const subject = `☀️ [સવારનો કામનો પ્લાન • ${todayIst}] ${dueToday.length} આજે ડિલિવરી | ${activeBookings.length} કુલ એક્ટિવ પ્રોજેક્ટ`;
    const adminHtml = `
<!DOCTYPE html>
<html>
<body style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;background:#FAF8F5;padding:24px;color:#1C1C1E;">
  <div style="max-width:680px;margin:0 auto;background:#fff;border-radius:18px;border:1px solid #E4E1DA;overflow:hidden;">
    <div style="background:#6B2E4C;padding:20px 24px;color:#fff;">
      <div style="font-size:11px;text-transform:uppercase;letter-spacing:1px;color:#FDE68A;font-weight:bold;">RSE | OS Daily Morning Plan (9:30 AM)</div>
      <h2 style="margin:4px 0 0;font-size:18px;">આજનું સ્ટુડિયો વર્ક પ્લાનિંગ — ${escapeHtml(todayIst)}</h2>
    </div>
    <div style="padding:20px 24px;font-size:13px;line-height:1.6;">
      <p style="margin:0 0 12px;">શુભ સવાર Keyurભાઈ 🙏, આજે સ્ટુડિયોમાં <strong>${activeBookings.length}</strong> એક્ટિવ પ્રોજેક્ટ્સ ચાલુ છે:</p>
      <div style="display:flex;gap:12px;margin-bottom:16px;">
        <div style="padding:10px 14px;background:#FFF7ED;border:1px solid #FED7AA;border-radius:10px;"><strong>આજે ડિલિવરી:</strong> ${dueToday.length}</div>
        <div style="padding:10px 14px;background:#FEF2F2;border:1px solid #FECACA;border-radius:10px;"><strong>ઓવરડ્યૂ:</strong> ${overdue.length}</div>
        <div style="padding:10px 14px;background:#F5F3FF;border:1px solid #DDD6FE;border-radius:10px;"><strong>અનઅસાઇન્ડ:</strong> ${unassigned.length}</div>
      </div>
      <table style="width:100%;border-collapse:collapse;font-size:12px;border:1px solid #E4E1DA;">
        <thead>
          <tr style="background:#FAF9F6;text-align:left;">
            <th style="padding:8px 10px;">Code</th>
            <th style="padding:8px 10px;">Project / Client</th>
            <th style="padding:8px 10px;">Editor</th>
            <th style="padding:8px 10px;">Delivery</th>
            <th style="padding:8px 10px;">Status</th>
          </tr>
        </thead>
        <tbody>
          ${activeBookings
            .slice(0, 25)
            .map((b) => renderTaskRowHtml(b, b.assignedTo ? staffNameById.get(b.assignedTo) : undefined))
            .join("")}
        </tbody>
      </table>
    </div>
  </div>
</body>
</html>`.trim();

    const adminRes = await sendZohoEmail({
      to: adminEmail,
      subject,
      text: `Morning Plan (${todayIst}): ${activeBookings.length} active, ${dueToday.length} due today, ${overdue.length} overdue, ${unassigned.length} unassigned.`,
      html: adminHtml,
    });
    if (adminRes.success) recipientsSent.push(adminEmail);

    // Individual Morning Tasks to Active Staff
    for (const member of staff.filter((m) => m.isActive && m.email && !m.isSuperAdmin && m.id !== "s1")) {
      const memberTasks = activeBookings.filter((b) => b.assignedTo === member.id);
      if (memberTasks.length === 0) continue;

      const empSubject = `☀️ [તમારું આજનું કામ • ${todayIst}] ${memberTasks.length} એડિટિંગ ટાસ્ક`;
      const empHtml = `
<!DOCTYPE html>
<html>
<body style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;background:#FAF8F5;padding:24px;color:#1C1C1E;">
  <div style="max-width:620px;margin:0 auto;background:#fff;border-radius:18px;border:1px solid #E4E1DA;overflow:hidden;">
    <div style="background:#6B2E4C;padding:18px 24px;color:#fff;">
      <div style="font-size:11px;color:#FDE68A;font-weight:bold;">RSE | OS • Morning Task List</div>
      <h2 style="margin:4px 0 0;font-size:17px;">નમસ્તે ${escapeHtml(member.name)} — આજનું ટાર્ગેટ (${escapeHtml(todayIst)})</h2>
    </div>
    <div style="padding:18px 24px;font-size:13px;">
      <p>આજે તમારા ખાતામાં નીચે મુજબ <strong>${memberTasks.length}</strong> પ્રોજેક્ટ્સ સોંપાયેલા છે:</p>
      <table style="width:100%;border-collapse:collapse;font-size:12px;border:1px solid #E4E1DA;">
        <thead><tr style="background:#FAF9F6;text-align:left;"><th style="padding:8px;">Code</th><th style="padding:8px;">Project</th><th style="padding:8px;">Editor</th><th style="padding:8px;">Delivery</th><th style="padding:8px;">Status</th></tr></thead>
        <tbody>${memberTasks.map((b) => renderTaskRowHtml(b, member.name)).join("")}</tbody>
      </table>
    </div>
  </div>
</body>
</html>`.trim();
      const empRes = await sendZohoEmail({
        to: member.email,
        subject: empSubject,
        text: `Good morning ${member.name}, you have ${memberTasks.length} active project(s) today (${todayIst}).`,
        html: empHtml,
      });
      if (empRes.success) recipientsSent.push(member.email);
    }
  } else {
    // EVENING REPORT (8:30 PM IST)
    const completedToday = todayActivities.filter(
      (a) => a.type === "work_link_added" || a.type === "status_changed"
    );
    const linksToday = todayActivities.filter((a) => a.type === "work_link_added");
    const revisionsToday = todayActivities.filter((a) => a.type === "revision_logged");
    const newToday = todayActivities.filter((a) => a.type === "booking_created");

    const subject = `🌙 [સાંજનો સ્ટુડિયો રિપોર્ટ • ${todayIst}] ${completedToday.length} અપડેટ્સ | ${linksToday.length} લિંક્સ મોકલાઈ`;
    const eveningAdminHtml = `
<!DOCTYPE html>
<html>
<body style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;background:#FAF8F5;padding:24px;color:#1C1C1E;">
  <div style="max-width:680px;margin:0 auto;background:#fff;border-radius:18px;border:1px solid #E4E1DA;overflow:hidden;">
    <div style="background:#1F2937;padding:20px 24px;color:#fff;">
      <div style="font-size:11px;text-transform:uppercase;letter-spacing:1px;color:#A7F3D0;font-weight:bold;">RSE | OS Daily Evening Wrap-Up (8:30 PM)</div>
      <h2 style="margin:4px 0 0;font-size:18px;">આજના કામનો પૂરો હિસાબ — ${escapeHtml(todayIst)}</h2>
    </div>
    <div style="padding:20px 24px;font-size:13px;line-height:1.6;">
      <p>નમસ્તે Keyurભાઈ 🙏, આજે દિવસભર થયેલી મુખ્ય પ્રવૃત્તિઓ:</p>
      <ul>
        <li><strong>નવા બુકિંગ સ્લોટ્સ:</strong> ${newToday.length}</li>
        <li><strong>કામની લિંક્સ / પ્રિવ્યૂ અપલોડ:</strong> ${linksToday.length}</li>
        <li><strong>ક્લાયન્ટ કરેક્શન / રિવિઝન નોંધાયા:</strong> ${revisionsToday.length}</li>
        <li><strong>કુલ સ્ટેજ અપડેટ્સ:</strong> ${completedToday.length}</li>
        <li><strong>હજી ચાલુ / બાકી પ્રોજેક્ટ્સ:</strong> ${activeBookings.length} (ઓવરડ્યૂ: ${overdue.length})</li>
      </ul>
      ${
        todayActivities.length > 0
          ? `<h4 style="margin:14px 0 8px;">આજની એક્ટિવિટી વિગત:</h4>
             <table style="width:100%;border-collapse:collapse;font-size:12px;border:1px solid #E4E1DA;">
               <thead><tr style="background:#FAF9F6;text-align:left;"><th style="padding:8px;">Project</th><th style="padding:8px;">Activity</th><th style="padding:8px;">By</th><th style="padding:8px;">Detail</th></tr></thead>
               <tbody>
                 ${todayActivities
                   .slice(0, 30)
                   .map(
                     (a) =>
                       `<tr><td style="padding:7px 8px;border-bottom:1px solid #ECE9E2;font-family:monospace;">${escapeHtml(a.bookingCode || "-")}</td><td style="padding:7px 8px;border-bottom:1px solid #ECE9E2;"><strong>${escapeHtml(a.title)}</strong></td><td style="padding:7px 8px;border-bottom:1px solid #ECE9E2;">${escapeHtml(a.actorName)}</td><td style="padding:7px 8px;border-bottom:1px solid #ECE9E2;">${escapeHtml(a.detail || "")}</td></tr>`
                   )
                   .join("")}
               </tbody>
             </table>`
          : `<p style="color:#6E6E73;">આજે કોઈ ઓટો-લોગ્ડ એક્ટિવિટી નોંધાયેલ નથી.</p>`
      }
    </div>
  </div>
</body>
</html>`.trim();

    const adminRes = await sendZohoEmail({
      to: adminEmail,
      subject,
      text: `Evening Report (${todayIst}): ${completedToday.length} updates, ${linksToday.length} links added, ${revisionsToday.length} revisions, ${activeBookings.length} remaining active.`,
      html: eveningAdminHtml,
    });
    if (adminRes.success) recipientsSent.push(adminEmail);

    // Individual Evening Wrap-Up to Active Staff
    for (const member of staff.filter((m) => m.isActive && m.email && !m.isSuperAdmin && m.id !== "s1")) {
      const myActsToday = todayActivities.filter(
        (a) => a.actorId === member.id || a.targetStaffId === member.id
      );
      const myRemaining = activeBookings.filter((b) => b.assignedTo === member.id);
      if (myActsToday.length === 0 && myRemaining.length === 0) continue;

      const empSubject = `🌙 [આજનો સાંજનો સારાંશ • ${todayIst}] ${myActsToday.length} અપડેટ | ${myRemaining.length} બાકી ટાસ્ક`;
      const empHtml = `
<!DOCTYPE html>
<html>
<body style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;background:#FAF8F5;padding:24px;color:#1C1C1E;">
  <div style="max-width:620px;margin:0 auto;background:#fff;border-radius:18px;border:1px solid #E4E1DA;overflow:hidden;">
    <div style="background:#1F2937;padding:18px 24px;color:#fff;">
      <div style="font-size:11px;color:#A7F3D0;font-weight:bold;">RSE | OS • Evening Report</div>
      <h2 style="margin:4px 0 0;font-size:17px;">નમસ્તે ${escapeHtml(member.name)} — આજનો સાંજનો રિપોર્ટ (${escapeHtml(todayIst)})</h2>
    </div>
    <div style="padding:18px 24px;font-size:13px;">
      <p>આજે તમારા દ્વારા થયેલ અપડેટ્સ: <strong>${myActsToday.length}</strong> | આવતીકાલ માટે બાકી ટાસ્ક: <strong>${myRemaining.length}</strong></p>
      ${
        myRemaining.length > 0
          ? `<table style="width:100%;border-collapse:collapse;font-size:12px;border:1px solid #E4E1DA;">
               <thead><tr style="background:#FAF9F6;text-align:left;"><th style="padding:8px;">Code</th><th style="padding:8px;">Project</th><th style="padding:8px;">Editor</th><th style="padding:8px;">Delivery</th><th style="padding:8px;">Status</th></tr></thead>
               <tbody>${myRemaining.map((b) => renderTaskRowHtml(b, member.name)).join("")}</tbody>
             </table>`
          : ""
      }
    </div>
  </div>
</body>
</html>`.trim();

      const empRes = await sendZohoEmail({
        to: member.email,
        subject: empSubject,
        text: `Evening summary (${todayIst}) for ${member.name}: ${myActsToday.length} updates today, ${myRemaining.length} active tasks remaining.`,
        html: empHtml,
      });
      if (empRes.success) recipientsSent.push(member.email);
    }
  }

  return {
    mode,
    dateIst: todayIst,
    sentCount: recipientsSent.length,
    recipients: recipientsSent,
  };
}
