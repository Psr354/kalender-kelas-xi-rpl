plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "id.sekeluarga.kalender"
    compileSdk = 34

    defaultConfig {
        applicationId = "id.sekeluarga.kalender"
        minSdk = 24
        targetSdk = 34
        versionCode = 1
        versionName = "1.0"
        // Alamat aplikasi web; widget memakai sesi login yang sama dengan WebView.
        buildConfigField("String", "BASE_URL", "\"https://kalender.sekeluarga.web.id\"")
    }

    buildFeatures { buildConfig = true }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
}

dependencies {
    implementation("androidx.work:work-runtime-ktx:2.9.1")
    testImplementation("junit:junit:4.13.2")
    testImplementation("org.json:json:20240303")
}
