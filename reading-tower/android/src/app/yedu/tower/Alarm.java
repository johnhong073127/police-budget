package app.yedu.tower;

import android.app.*;
import android.content.*;
import android.os.Build;
import java.util.Calendar;

/** 到点发通知。提醒时间存在手机里，重启、改时间后会重新排定。 */
public class Alarm extends BroadcastReceiver {
    static final String DAILY = "app.yedu.tower.DAILY", TIMER = "app.yedu.tower.TIMER";

    static SharedPreferences prefs(Context c) { return c.getSharedPreferences("yedu", Context.MODE_PRIVATE); }

    @Override public void onReceive(Context c, Intent i) {
        String a = i.getAction();
        SharedPreferences p = prefs(c);
        if (DAILY.equals(a)) {
            Calendar n = Calendar.getInstance();
            String today = n.get(Calendar.YEAR) + "-" + (n.get(Calendar.MONTH) + 1) + "-" + n.get(Calendar.DAY_OF_MONTH);
            if (!today.equals(p.getString("done", ""))) show(c, 1, "该读书了", p.getString("text", "挑一本书，先读 10 分钟。"));
        } else if (TIMER.equals(a)) {
            p.edit().remove("timer").apply();
            show(c, 2, "时间到，可以攻击了", "合上书，写一句心得打出暴击。");
        }
        scheduleDaily(c);
        long t = p.getLong("timer", 0);
        if (t > System.currentTimeMillis()) set(c, TIMER, t);
    }

    static void scheduleDaily(Context c) {
        String v = prefs(c).getString("time", "21:00");
        if (v.isEmpty()) { cancel(c, DAILY); return; }
        String[] s = v.split(":");
        Calendar t = Calendar.getInstance();
        t.set(Calendar.HOUR_OF_DAY, Integer.parseInt(s[0]));
        t.set(Calendar.MINUTE, Integer.parseInt(s[1]));
        t.set(Calendar.SECOND, 0);
        t.set(Calendar.MILLISECOND, 0);
        if (t.getTimeInMillis() <= System.currentTimeMillis()) t.add(Calendar.DAY_OF_MONTH, 1);
        set(c, DAILY, t.getTimeInMillis());
    }

    static PendingIntent intent(Context c, String action) {
        return PendingIntent.getBroadcast(c, 0, new Intent(c, Alarm.class).setAction(action),
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    static void set(Context c, String action, long at) {
        AlarmManager m = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        if (Build.VERSION.SDK_INT < 31 || m.canScheduleExactAlarms()) m.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, intent(c, action));
        else m.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, intent(c, action));
    }

    static void cancel(Context c, String action) {
        ((AlarmManager) c.getSystemService(Context.ALARM_SERVICE)).cancel(intent(c, action));
    }

    static void show(Context c, int id, String title, String text) {
        NotificationManager m = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        Notification.Builder b;
        if (Build.VERSION.SDK_INT >= 26) {
            m.createNotificationChannel(new NotificationChannel("read", "阅读提醒", NotificationManager.IMPORTANCE_HIGH));
            b = new Notification.Builder(c, "read");
        } else b = new Notification.Builder(c).setPriority(Notification.PRIORITY_HIGH).setDefaults(Notification.DEFAULT_ALL);
        Intent open = new Intent(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        m.notify(id, b.setSmallIcon(R.drawable.ic_note).setColor(0xffc92f4b).setContentTitle(title).setContentText(text)
            .setStyle(new Notification.BigTextStyle().bigText(text)).setAutoCancel(true)
            .setContentIntent(PendingIntent.getActivity(c, 0, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE)).build());
    }
}
