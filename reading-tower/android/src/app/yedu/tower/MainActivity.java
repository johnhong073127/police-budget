package app.yedu.tower;

import android.app.*;
import android.content.*;
import android.net.Uri;
import android.os.*;
import android.provider.Settings;
import android.webkit.*;

/** 外壳：显示网页版游戏，并把“到点通知”交给手机系统。 */
public class MainActivity extends Activity {
    static final String HOME = "https://johnhong073127.github.io/police-budget/reading-tower/";
    WebView web;
    ValueCallback<Uri[]> pick;

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        web = new WebView(this);
        web.setBackgroundColor(0xff040d1c);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        web.addJavascriptInterface(new Bridge(), "Droid");
        web.setWebViewClient(new WebViewClient() {
            // 只有游戏自己的页面留在 App 里（也只有它能用 Droid），新闻等外部链接交给浏览器
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                String u = r.getUrl().toString();
                if (u.startsWith(HOME)) return false;
                if (u.startsWith("https://")) try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(u))); } catch (ActivityNotFoundException ignored) { }
                return true;
            }
            @Override public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) {
                if (r.isForMainFrame()) v.loadDataWithBaseURL(null, "<meta name=viewport content='width=device-width'><body style='background:#040d1c;color:#f3efe2;font:18px sans-serif;padding:30vh 24px;text-align:center'>第一次打开需要联网。<p><a style='color:#f0c872' href='" + HOME + "'>联网后点这里重试</a>", "text/html", "utf-8", null);
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            // 网页里“选择 PDF”：打开系统的文件选择器，可以多选
            @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
                if (pick != null) pick.onReceiveValue(null);
                pick = cb;
                Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("application/pdf").putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
                try { startActivityForResult(i, 2); } catch (ActivityNotFoundException e) { pick = null; return false; }
                return true;
            }
        });
        setContentView(web);
        web.loadUrl(HOME);
        Alarm.scheduleDaily(this);
        if (!allowed() && Build.VERSION.SDK_INT >= 33) requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"}, 1);
    }

    boolean allowed() { return ((NotificationManager) getSystemService(NOTIFICATION_SERVICE)).areNotificationsEnabled(); }

    @Override public void onRequestPermissionsResult(int c, String[] p, int[] r) { refresh(); }
    @Override protected void onResume() { super.onResume(); web.onResume(); refresh(); }
    @Override protected void onPause() { web.onPause(); super.onPause(); }
    @Override protected void onDestroy() { web.destroy(); super.onDestroy(); }
    @Override protected void onActivityResult(int c, int result, Intent d) {
        if (c != 2 || pick == null) return;
        Uri[] u = null;
        if (result == RESULT_OK && d != null) {
            ClipData k = d.getClipData();
            if (k != null) { u = new Uri[k.getItemCount()]; for (int i = 0; i < u.length; i++) u[i] = k.getItemAt(i).getUri(); }
            else if (d.getData() != null) u = new Uri[]{d.getData()};
        }
        pick.onReceiveValue(u); pick = null;
    }
    /** 正在看书时，返回键先关掉书。 */
    @Override public void onBackPressed() {
        web.evaluateJavascript("!!(window.onBack&&onBack())", new ValueCallback<String>() { @Override public void onReceiveValue(String v) { if (!"true".equals(v)) moveTaskToBack(true); } });
    }
    void refresh() { web.evaluateJavascript("window.onDroidPermission&&onDroidPermission()", null); }

    class Bridge {
        /** 有这个方法，网页就知道外壳支持选文件。 */
        @JavascriptInterface public boolean files() { return true; }
        @JavascriptInterface public String reminder() { return Alarm.prefs(MainActivity.this).getString("time", "21:00"); }
        @JavascriptInterface public boolean allowed() { return MainActivity.this.allowed(); }
        @JavascriptInterface public void setReminder(String t) {
            if (!t.isEmpty() && !t.matches("([01]\\d|2[0-3]):[0-5]\\d")) return;
            Alarm.prefs(MainActivity.this).edit().putString("time", t).apply();
            Alarm.scheduleDaily(MainActivity.this);
        }
        /** done：今天已读满时为当天日期，到点就不再打扰。 */
        @JavascriptInterface public void text(String done, String text) {
            Alarm.prefs(MainActivity.this).edit().putString("done", done).putString("text", text).apply();
        }
        /** 阅读计时结束的时刻；0 表示取消。 */
        @JavascriptInterface public void timer(double at, String book) {
            long t = (long) at;
            if (t > System.currentTimeMillis()) { Alarm.prefs(MainActivity.this).edit().putLong("timer", t).apply(); Alarm.set(MainActivity.this, Alarm.TIMER, t); }
            else { Alarm.prefs(MainActivity.this).edit().remove("timer").apply(); Alarm.cancel(MainActivity.this, Alarm.TIMER); }
        }
        @JavascriptInterface public boolean test() {
            if (MainActivity.this.allowed()) { Alarm.show(MainActivity.this, 1, "该读书了", Alarm.prefs(MainActivity.this).getString("text", "挑一本书，先读 10 分钟。")); return true; }
            runOnUiThread(new Runnable() { @Override public void run() {
                Intent i = Build.VERSION.SDK_INT >= 26 ? new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName())
                    : new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getPackageName()));
                startActivity(i);
            } });
            return false;
        }
    }
}
