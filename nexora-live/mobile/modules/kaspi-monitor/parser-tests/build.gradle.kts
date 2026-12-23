// Runs the parser tests on a plain JVM, without the Android SDK: gradle -p modules/kaspi-monitor/parser-tests test
plugins { kotlin("jvm") version "2.1.20" }
repositories { mavenCentral() }
dependencies { testImplementation("junit:junit:4.13.2") }
sourceSets {
  main { kotlin.srcDir("../android/src/main/java"); kotlin.include("**/Parser.kt") }
  test { kotlin.srcDir("../android/src/test/java"); kotlin.include("**/ParserTest.kt") }
}
