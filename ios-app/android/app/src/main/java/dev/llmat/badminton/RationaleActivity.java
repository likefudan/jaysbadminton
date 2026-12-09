package dev.llmat.badminton;

import android.app.Activity;
import android.os.Bundle;
import android.widget.ScrollView;
import android.widget.TextView;

/** "Why does this app read my health data": Health Connect opens it from its permission screen. */
public class RationaleActivity extends Activity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        int pad = (int) (20 * getResources().getDisplayMetrics().density);
        TextView text = new TextView(this);
        text.setText(R.string.health_rationale);
        text.setTextSize(16f);
        text.setPadding(pad, pad, pad, pad);
        ScrollView scroll = new ScrollView(this);
        scroll.setFitsSystemWindows(true);
        scroll.addView(text);
        setContentView(scroll);
    }
}
