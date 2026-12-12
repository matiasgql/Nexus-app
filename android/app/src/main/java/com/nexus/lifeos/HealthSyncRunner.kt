package com.nexus.lifeos

import android.content.Context
import android.content.SharedPreferences
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.HealthConnectFeatures
import androidx.health.connect.client.permission.HealthPermission
import androidx.health.connect.client.records.ActiveCaloriesBurnedRecord
import androidx.health.connect.client.records.DistanceRecord
import androidx.health.connect.client.records.ExerciseSessionRecord
import androidx.health.connect.client.records.HeartRateRecord
import androidx.health.connect.client.records.OxygenSaturationRecord
import androidx.health.connect.client.records.Record
import androidx.health.connect.client.records.RestingHeartRateRecord
import androidx.health.connect.client.records.SleepSessionRecord
import androidx.health.connect.client.records.StepsRecord
import androidx.health.connect.client.records.TotalCaloriesBurnedRecord
import androidx.health.connect.client.records.WeightRecord
import androidx.health.connect.client.request.AggregateRequest
import androidx.health.connect.client.request.ReadRecordsRequest
import androidx.health.connect.client.time.TimeRangeFilter
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject
import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.concurrent.TimeUnit

data class SyncOutcome(
    val ok: Boolean,
    val summariesSent: Int = 0,
    val workoutsSent: Int = 0,
    val syncedAt: String? = null,
    val error: String? = null
)

object HealthSyncRunner {
    private const val PREFS_NAME = "nexus_health_secure_prefs"
    private const val KEY_SERVER_URL = "server_url"
    private const val KEY_API_KEY = "api_key"

    val BASE_PERMISSIONS: Set<String> = setOf(
        HealthPermission.getReadPermission(StepsRecord::class),
        HealthPermission.getReadPermission(SleepSessionRecord::class),
        HealthPermission.getReadPermission(HeartRateRecord::class),
        HealthPermission.getReadPermission(RestingHeartRateRecord::class),
        HealthPermission.getReadPermission(ActiveCaloriesBurnedRecord::class),
        HealthPermission.getReadPermission(TotalCaloriesBurnedRecord::class),
        HealthPermission.getReadPermission(DistanceRecord::class),
        HealthPermission.getReadPermission(ExerciseSessionRecord::class),
        HealthPermission.getReadPermission(OxygenSaturationRecord::class),
        HealthPermission.getReadPermission(WeightRecord::class)
    )

    fun allPermissions(client: HealthConnectClient): Set<String> {
        val perms = BASE_PERMISSIONS.toMutableSet()
        try {
            val bgStatus = client.features.getFeatureStatus(
                HealthConnectFeatures.FEATURE_READ_HEALTH_DATA_IN_BACKGROUND
            )
            if (bgStatus == HealthConnectFeatures.FEATURE_STATUS_AVAILABLE) {
                perms.add(HealthPermission.PERMISSION_READ_HEALTH_DATA_IN_BACKGROUND)
            }
        } catch (_: Throwable) {
            // Older Health Connect versions do not expose background read feature check
        }
        return perms
    }

    private fun getPrefs(context: Context): SharedPreferences {
        return try {
            val masterKey = MasterKey.Builder(context)
                .setKeyScheme(MasterKey.KeyScheme.AES256_GCM)
                .build()
            EncryptedSharedPreferences.create(
                context,
                PREFS_NAME,
                masterKey,
                EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
                EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM
            )
        } catch (_: Throwable) {
            context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        }
    }

    fun saveCredentials(context: Context, serverUrl: String, apiKey: String) {
        getPrefs(context).edit()
            .putString(KEY_SERVER_URL, serverUrl.trimEnd('/'))
            .putString(KEY_API_KEY, apiKey.trim())
            .apply()
    }

    fun getCredentials(context: Context): Pair<String, String>? {
        val prefs = getPrefs(context)
        val url = prefs.getString(KEY_SERVER_URL, null)
        val key = prefs.getString(KEY_API_KEY, null)
        if (url.isNullOrBlank() || key.isNullOrBlank()) return null
        return url to key
    }

    private data class DailyBucket(
        var steps: Long = 0L,
        var hasSteps: Boolean = false,
        var sleepTotalMin: Int = 0,
        var sleepDeepMin: Int = 0,
        var sleepLightMin: Int = 0,
        var sleepRemMin: Int = 0,
        var sleepAwakeMin: Int = 0,
        var hasSleep: Boolean = false,
        val hrSamples: MutableList<Long> = mutableListOf(),
        val hrRestingSamples: MutableList<Long> = mutableListOf(),
        var activeCalories: Double = 0.0,
        var hasActiveCal: Boolean = false,
        var totalCalories: Double = 0.0,
        var hasTotalCal: Boolean = false,
        var distanceMeters: Double = 0.0,
        var hasDistance: Boolean = false,
        val spo2Samples: MutableList<Double> = mutableListOf(),
        var weightKg: Double? = null,
        var weightTime: Instant? = null
    )

    private suspend fun <T : Record> readAllRecords(
        client: HealthConnectClient,
        recordType: kotlin.reflect.KClass<T>,
        range: TimeRangeFilter
    ): List<T> {
        val all = mutableListOf<T>()
        var pageToken: String? = null
        do {
            val res = client.readRecords(
                ReadRecordsRequest(
                    recordType = recordType,
                    timeRangeFilter = range,
                    pageToken = pageToken
                )
            )
            all.addAll(res.records)
            pageToken = res.pageToken
        } while (pageToken != null)
        return all
    }

    suspend fun sync(context: Context, daysBack: Int = 7): SyncOutcome {
        val creds = getCredentials(context)
            ?: return SyncOutcome(ok = false, error = "App no vinculada (falta serverUrl/apiKey)")
        val (serverUrl, apiKey) = creds

        val status = HealthConnectClient.getSdkStatus(context)
        if (status != HealthConnectClient.SDK_AVAILABLE) {
            return SyncOutcome(ok = false, error = "Health Connect no disponible (status=$status)")
        }

        val client = HealthConnectClient.getOrCreate(context)
        val granted = client.permissionController.getGrantedPermissions()
        if (granted.isEmpty()) {
            return SyncOutcome(ok = false, error = "Sin permisos de lectura en Health Connect")
        }

        val zone = ZoneId.systemDefault()
        val endTime = Instant.now()
        val startDate = LocalDate.now(zone).minusDays((daysBack - 1).coerceAtLeast(1).toLong())
        val startTime = startDate.atStartOfDay(zone).toInstant()
        val range = TimeRangeFilter.between(startTime, endTime)
        val dateFmt = DateTimeFormatter.ISO_LOCAL_DATE

        val buckets = linkedMapOf<String, DailyBucket>()
        fun bucketFor(instant: Instant): DailyBucket {
            val d = instant.atZone(zone).toLocalDate().format(dateFmt)
            return buckets.getOrPut(d) { DailyBucket() }
        }

        // 1. Steps (deduplicated per local day via StepsRecord.COUNT_TOTAL)
        runCatching {
            if (granted.contains(HealthPermission.getReadPermission(StepsRecord::class))) {
                val todayLocal = LocalDate.now(zone)
                var d = startDate
                while (!d.isAfter(todayLocal)) {
                    val dayStart = d.atStartOfDay(zone).toInstant()
                    val dayEnd = if (d == todayLocal) endTime else d.plusDays(1).atStartOfDay(zone).toInstant()
                    val agg = client.aggregate(
                        AggregateRequest(
                            metrics = setOf(StepsRecord.COUNT_TOTAL),
                            timeRangeFilter = TimeRangeFilter.between(dayStart, dayEnd)
                        )
                    )
                    val totalSteps = agg[StepsRecord.COUNT_TOTAL]
                    if (totalSteps != null && totalSteps > 0L) {
                        val b = buckets.getOrPut(d.format(dateFmt)) { DailyBucket() }
                        b.steps = totalSteps
                        b.hasSteps = true
                    }
                    d = d.plusDays(1)
                }
            }
        }

        // 2. Sleep (assign sleep session to the wake-up date = endTime)
        runCatching {
            if (granted.contains(HealthPermission.getReadPermission(SleepSessionRecord::class))) {
                val records = readAllRecords(client, SleepSessionRecord::class, range)
                for (r in records) {
                    val b = bucketFor(r.endTime)
                    val totalMin = Duration.between(r.startTime, r.endTime).toMinutes().toInt()
                    b.sleepTotalMin += totalMin
                    b.hasSleep = true
                    for (stage in r.stages) {
                        val mins = Duration.between(stage.startTime, stage.endTime).toMinutes().toInt()
                        when (stage.stage) {
                            SleepSessionRecord.STAGE_TYPE_DEEP -> b.sleepDeepMin += mins
                            SleepSessionRecord.STAGE_TYPE_LIGHT,
                            SleepSessionRecord.STAGE_TYPE_SLEEPING -> b.sleepLightMin += mins
                            SleepSessionRecord.STAGE_TYPE_REM -> b.sleepRemMin += mins
                            SleepSessionRecord.STAGE_TYPE_AWAKE,
                            SleepSessionRecord.STAGE_TYPE_OUT_OF_BED -> b.sleepAwakeMin += mins
                        }
                    }
                }
            }
        }

        // 3. Heart Rate (paginated; also kept for workout avgHr)
        val allHrSamples = mutableListOf<Pair<Instant, Long>>()
        runCatching {
            if (granted.contains(HealthPermission.getReadPermission(HeartRateRecord::class))) {
                val records = readAllRecords(client, HeartRateRecord::class, range)
                for (r in records) {
                    for (s in r.samples) {
                        allHrSamples.add(s.time to s.beatsPerMinute)
                        bucketFor(s.time).hrSamples.add(s.beatsPerMinute)
                    }
                }
            }
        }

        // 4. Resting Heart Rate
        runCatching {
            if (granted.contains(HealthPermission.getReadPermission(RestingHeartRateRecord::class))) {
                val records = readAllRecords(client, RestingHeartRateRecord::class, range)
                for (r in records) {
                    bucketFor(r.time).hrRestingSamples.add(r.beatsPerMinute)
                }
            }
        }

        // 5. Active Calories
        val activeCalRecords = mutableListOf<ActiveCaloriesBurnedRecord>()
        runCatching {
            if (granted.contains(HealthPermission.getReadPermission(ActiveCaloriesBurnedRecord::class))) {
                val records = readAllRecords(client, ActiveCaloriesBurnedRecord::class, range)
                activeCalRecords.addAll(records)
                for (r in records) {
                    val b = bucketFor(r.endTime)
                    b.activeCalories += r.energy.inKilocalories
                    b.hasActiveCal = true
                }
            }
        }

        // 6. Total Calories
        runCatching {
            if (granted.contains(HealthPermission.getReadPermission(TotalCaloriesBurnedRecord::class))) {
                val records = readAllRecords(client, TotalCaloriesBurnedRecord::class, range)
                for (r in records) {
                    val b = bucketFor(r.endTime)
                    b.totalCalories += r.energy.inKilocalories
                    b.hasTotalCal = true
                }
            }
        }

        // 7. Distance
        val distanceRecords = mutableListOf<DistanceRecord>()
        runCatching {
            if (granted.contains(HealthPermission.getReadPermission(DistanceRecord::class))) {
                val records = readAllRecords(client, DistanceRecord::class, range)
                distanceRecords.addAll(records)
                for (r in records) {
                    val b = bucketFor(r.endTime)
                    b.distanceMeters += r.distance.inMeters
                    b.hasDistance = true
                }
            }
        }

        // 8. SpO2
        runCatching {
            if (granted.contains(HealthPermission.getReadPermission(OxygenSaturationRecord::class))) {
                val records = readAllRecords(client, OxygenSaturationRecord::class, range)
                for (r in records) {
                    bucketFor(r.time).spo2Samples.add(r.percentage.value)
                }
            }
        }

        // 8b. Weight (latest measurement per day in kg)
        runCatching {
            if (granted.contains(HealthPermission.getReadPermission(WeightRecord::class))) {
                val records = readAllRecords(client, WeightRecord::class, range)
                for (r in records) {
                    val b = bucketFor(r.time)
                    val kg = r.weight.inKilograms
                    if (kg > 0 && (b.weightTime == null || r.time.isAfter(b.weightTime))) {
                        b.weightKg = Math.round(kg * 10.0) / 10.0
                        b.weightTime = r.time
                    }
                }
            }
        }

        // 9. Workouts
        val workoutsArray = JSONArray()
        runCatching {
            if (granted.contains(HealthPermission.getReadPermission(ExerciseSessionRecord::class))) {
                val records = readAllRecords(client, ExerciseSessionRecord::class, range)
                for (r in records) {
                    val durMin = Duration.between(r.startTime, r.endTime).toMinutes().toInt()
                    val sessionHr = allHrSamples
                        .filter { (t, _) -> !t.isBefore(r.startTime) && !t.isAfter(r.endTime) }
                        .map { it.second }
                    val sessionCal = activeCalRecords
                        .filter { !it.endTime.isBefore(r.startTime) && !it.startTime.isAfter(r.endTime) }
                        .sumOf { it.energy.inKilocalories }
                    val sessionDist = distanceRecords
                        .filter { !it.endTime.isBefore(r.startTime) && !it.startTime.isAfter(r.endTime) }
                        .sumOf { it.distance.inMeters }

                    val obj = JSONObject().apply {
                        put("externalId", r.metadata.id)
                        put("type", exerciseTypeName(r.exerciseType))
                        put("startTime", r.startTime.toString())
                        put("endTime", r.endTime.toString())
                        put("durationMinutes", durMin.coerceAtLeast(0))
                        if (sessionCal > 0.0) put("calories", sessionCal)
                        if (sessionDist > 0.0) put("distanceMeters", sessionDist)
                        if (sessionHr.isNotEmpty()) put("avgHr", sessionHr.average().toInt())
                    }
                    workoutsArray.put(obj)
                }
            }
        }

        val summariesArray = JSONArray()
        for ((date, b) in buckets) {
            val obj = JSONObject().apply {
                put("date", date)
                if (b.hasSteps) put("steps", b.steps.toInt())
                if (b.hasSleep) {
                    put("sleepTotalMinutes", b.sleepTotalMin)
                    put("sleepDeepMinutes", b.sleepDeepMin)
                    put("sleepLightMinutes", b.sleepLightMin)
                    put("sleepRemMinutes", b.sleepRemMin)
                    put("sleepAwakeMinutes", b.sleepAwakeMin)
                }
                if (b.hrSamples.isNotEmpty()) {
                    put("hrAvg", Math.round(b.hrSamples.average()).toDouble())
                    put("hrMin", b.hrSamples.min().toInt())
                    put("hrMax", b.hrSamples.max().toInt())
                }
                if (b.hrRestingSamples.isNotEmpty()) {
                    put("hrResting", b.hrRestingSamples.average().toInt())
                } else if (b.hrSamples.isNotEmpty()) {
                    // Fallback for Mi Fitness / Redmi Watch: 10th percentile (average of lowest 10% samples)
                    val sorted = b.hrSamples.sorted()
                    val count = maxOf(1, sorted.size / 10)
                    put("hrResting", sorted.take(count).average().toInt())
                }
                if (b.hasActiveCal) put("activeCalories", b.activeCalories)
                if (b.hasTotalCal) put("totalCalories", b.totalCalories)
                if (b.hasDistance) put("distanceMeters", b.distanceMeters)
                if (b.spo2Samples.isNotEmpty()) put("spo2Avg", b.spo2Samples.average())
                if (b.weightKg != null) put("weightKg", b.weightKg)
            }
            summariesArray.put(obj)
        }

        val payload = JSONObject().apply {
            put("summaries", summariesArray)
            put("workouts", workoutsArray)
        }

        val http = OkHttpClient.Builder()
            .connectTimeout(20, TimeUnit.SECONDS)
            .readTimeout(30, TimeUnit.SECONDS)
            .build()

        val req = Request.Builder()
            .url("$serverUrl/api/health/ingest")
            .addHeader("Authorization", "Bearer $apiKey")
            .addHeader("Content-Type", "application/json")
            .post(payload.toString().toRequestBody("application/json; charset=utf-8".toMediaType()))
            .build()

        return http.newCall(req).execute().use { resp ->
            if (!resp.isSuccessful) {
                SyncOutcome(
                    ok = false,
                    error = "HTTP ${resp.code}: ${resp.body?.string()?.take(200) ?: ""}"
                )
            } else {
                val body = JSONObject(resp.body?.string() ?: "{}")
                SyncOutcome(
                    ok = true,
                    summariesSent = summariesArray.length(),
                    workoutsSent = workoutsArray.length(),
                    syncedAt = body.optString("syncedAt", Instant.now().toString())
                )
            }
        }
    }

    private fun exerciseTypeName(code: Int): String = when (code) {
        ExerciseSessionRecord.EXERCISE_TYPE_RUNNING -> "Correr"
        ExerciseSessionRecord.EXERCISE_TYPE_WALKING -> "Caminar"
        ExerciseSessionRecord.EXERCISE_TYPE_BIKING -> "Ciclismo"
        ExerciseSessionRecord.EXERCISE_TYPE_SWIMMING_POOL,
        ExerciseSessionRecord.EXERCISE_TYPE_SWIMMING_OPEN_WATER -> "Natación"
        ExerciseSessionRecord.EXERCISE_TYPE_STRENGTH_TRAINING,
        ExerciseSessionRecord.EXERCISE_TYPE_WEIGHTLIFTING -> "Pesas"
        ExerciseSessionRecord.EXERCISE_TYPE_YOGA -> "Yoga"
        ExerciseSessionRecord.EXERCISE_TYPE_HIKING -> "Senderismo"
        ExerciseSessionRecord.EXERCISE_TYPE_HIGH_INTENSITY_INTERVAL_TRAINING -> "HIIT"
        else -> "Otro"
    }
}
