# Add project specific ProGuard rules here.
# You can control the set of applied configuration files using the
# proguardFiles setting in build.gradle.
#
# For more details, see
#   http://developer.android.com/guide/developing/tools/proguard.html

# If your project uses WebView with JS, uncomment the following
# and specify the fully qualified class name to the JavaScript interface
# class:
#-keepclassmembers class fqcn.of.javascript.interface.for.webview {
#   public *;
#}

# Uncomment this to preserve the line number information for
# debugging stack traces.
#-keepattributes SourceFile,LineNumberTable

# If you keep the line number information, uncomment this to
# hide the original source file name.
#-renamesourcefileattribute SourceFile

# R8 full mode strips default constructors when library consumer rules only keep the class.
# Glance 1.1.1 transitively pulls WorkManager 2.7.1 + Room 2.2.5, which instantiate these
# via reflection (e.g. WorkDatabase_Impl on startup, OverwritingInputMerger on widget work).
-keep class * extends androidx.room.RoomDatabase {
    <init>();
}
-keep class * extends androidx.work.InputMerger {
    <init>();
}
-keep public class * extends androidx.glance.appwidget.action.ActionCallback {
    public <init>();
}
