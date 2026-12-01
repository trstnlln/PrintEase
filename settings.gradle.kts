pluginManagement { repositories { google(); mavenCentral(); gradlePluginPortal() } }
dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        if (System.getenv("GITHUB_ACTIONS") == "true") {
            // Use Google's Maven Central mirror for the large Robolectric runtime in CI.
            exclusiveContent {
                forRepository {
                    maven {
                        name = "GoogleMavenCentralMirror"
                        url = uri("https://maven-central.storage-download.googleapis.com/maven2")
                    }
                }
                filter { includeModule("org.robolectric", "nativeruntime-dist-compat") }
            }
        }
        mavenCentral()
    }
}
rootProject.name = "PrintEase"
include(":app")
