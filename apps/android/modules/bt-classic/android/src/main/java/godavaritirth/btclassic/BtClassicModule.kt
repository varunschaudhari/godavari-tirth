package godavaritirth.btclassic

import android.annotation.SuppressLint
import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothManager
import android.bluetooth.BluetoothSocket
import android.content.Context
import android.util.Base64
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.IOException
import java.util.UUID

/**
 * Classic Bluetooth (serial port profile, SPP) printing, for printers that don't speak Bluetooth Low Energy.
 * The printer is paired once in Android's Bluetooth settings; the app lists paired devices and writes raw
 * ESC/POS bytes to the chosen one. The connection stays open between bills and reopens if it drops.
 */
class BtClassicModule : Module() {
  private val sppUuid: UUID = UUID.fromString("00001101-0000-1000-8000-00805F9B34FB")
  private val lock = Any()
  private var socket: BluetoothSocket? = null
  private var socketAddress: String? = null

  private fun adapter(): BluetoothAdapter {
    val ctx = appContext.reactContext ?: throw IllegalStateException("The app isn't ready yet")
    val manager = ctx.getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager
    val a = manager?.adapter ?: throw IllegalStateException("This phone has no Bluetooth")
    if (!a.isEnabled) throw IllegalStateException("Bluetooth is off. Turn it on and try again.")
    return a
  }

  @SuppressLint("MissingPermission")
  private fun open(address: String): BluetoothSocket {
    val a = adapter()
    a.cancelDiscovery()
    val device = a.getRemoteDevice(address)
    return try {
      device.createRfcommSocketToServiceRecord(sppUuid).also { it.connect() }
    } catch (e: IOException) {
      // Many cheap printers only accept the insecure channel.
      device.createInsecureRfcommSocketToServiceRecord(sppUuid).also { it.connect() }
    }
  }

  private fun closeQuietly() {
    try {
      socket?.close()
    } catch (_: IOException) {
    }
    socket = null
    socketAddress = null
  }

  @SuppressLint("MissingPermission")
  override fun definition() = ModuleDefinition {
    Name("BtClassic")

    AsyncFunction("pairedDevices") {
      adapter().bondedDevices.map { d -> mapOf("id" to d.address, "name" to (d.name ?: d.address)) }
    }

    AsyncFunction("write") { address: String, base64: String ->
      val bytes = Base64.decode(base64, Base64.DEFAULT)
      synchronized(lock) {
        val current = socket
        val s = if (current != null && current.isConnected && socketAddress == address) {
          current
        } else {
          closeQuietly()
          open(address).also {
            socket = it
            socketAddress = address
          }
        }
        try {
          s.outputStream.write(bytes)
          s.outputStream.flush()
        } catch (e: IOException) {
          closeQuietly()
          throw e
        }
      }
      Unit
    }

    AsyncFunction("disconnect") {
      synchronized(lock) { closeQuietly() }
      Unit
    }

    OnDestroy {
      synchronized(lock) { closeQuietly() }
    }
  }
}
