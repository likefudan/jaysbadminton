package dev.llmat.badminton

import android.content.Intent
import androidx.activity.result.ActivityResult
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.PermissionController
import androidx.health.connect.client.permission.HealthPermission
import androidx.health.connect.client.records.ActiveCaloriesBurnedRecord
import androidx.health.connect.client.request.AggregateRequest
import androidx.health.connect.client.time.TimeRangeFilter
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.ActivityCallback
import com.getcapacitor.annotation.CapacitorPlugin
import java.time.LocalDateTime
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import kotlin.math.roundToInt
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch

/**
 * The same `Calories.read({start, end, timeZone})` → `{kcal}` as the iPhone app's plugin
 * (CapacitorView.swift), from Health Connect: the active calories burned between two local times
 * ("YYYY-MM-DD HH:mm", as the site gives them). The first time, Health Connect asks.
 */
@CapacitorPlugin(name = "Calories")
class CaloriesPlugin : Plugin() {
    private val permission = HealthPermission.getReadPermission(ActiveCaloriesBurnedRecord::class)
    private val scope = CoroutineScope(Dispatchers.Main)

    @PluginMethod
    fun read(call: PluginCall) {
        if (HealthConnectClient.getSdkStatus(context, PROVIDER) != HealthConnectClient.SDK_AVAILABLE) {
            call.reject("Health Connect is not available", "unavailable")
            return
        }
        val client = HealthConnectClient.getOrCreate(context)
        scope.launch {
            try {
                if (permission in client.permissionController.getGrantedPermissions()) {
                    answer(call, client)
                } else {
                    val intent = PermissionController.createRequestPermissionResultContract(PROVIDER)
                        .createIntent(context, setOf(permission))
                    startActivityForResult(call, intent, "permissionAnswered")
                }
            } catch (e: Exception) {
                call.reject(e.message ?: "read failed", "failed")
            }
        }
    }

    @ActivityCallback
    private fun permissionAnswered(call: PluginCall?, result: ActivityResult) {
        if (call == null) return
        val client = HealthConnectClient.getOrCreate(context)
        scope.launch {
            try {
                if (permission in client.permissionController.getGrantedPermissions()) answer(call, client)
                else call.reject("not allowed", "denied")
            } catch (e: Exception) {
                call.reject(e.message ?: "read failed", "failed")
            }
        }
    }

    private suspend fun answer(call: PluginCall, client: HealthConnectClient) {
        val zone = ZoneId.of(call.getString("timeZone") ?: "America/Los_Angeles")
        val start = LocalDateTime.parse(call.getString("start") ?: "", FORMAT).atZone(zone).toInstant()
        val end = LocalDateTime.parse(call.getString("end") ?: "", FORMAT).atZone(zone).toInstant()
        if (!end.isAfter(start)) {
            call.reject("end before start", "bad_range")
            return
        }
        // Aggregating lets Health Connect drop the same calories written by two apps (watch + phone).
        val total = client.aggregate(
            AggregateRequest(
                metrics = setOf(ActiveCaloriesBurnedRecord.ACTIVE_CALORIES_TOTAL),
                timeRangeFilter = TimeRangeFilter.between(start, end),
            ),
        )
        val kcal = total[ActiveCaloriesBurnedRecord.ACTIVE_CALORIES_TOTAL]?.inKilocalories ?: 0.0
        call.resolve(JSObject().put("kcal", kcal.roundToInt()))
    }

    companion object {
        private const val PROVIDER = "com.google.android.apps.healthdata"
        private val FORMAT: DateTimeFormatter = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm")
    }
}
