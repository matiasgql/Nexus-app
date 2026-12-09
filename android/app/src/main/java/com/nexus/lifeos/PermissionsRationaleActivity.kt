package com.nexus.lifeos

import android.os.Bundle
import android.widget.LinearLayout
import android.widget.TextView
import android.graphics.Color
import androidx.appcompat.app.AppCompatActivity

class PermissionsRationaleActivity : AppCompatActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val layout = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(64, 96, 64, 64)
            setBackgroundColor(Color.BLACK)
        }

        val title = TextView(this).apply {
            text = "Nexus OS · Privacidad de Salud"
            textSize = 20f
            setTextColor(Color.WHITE)
        }

        val body = TextView(this).apply {
            text = "\nNexus OS lee tus datos de Health Connect (pasos, sueño, frecuencia cardíaca, calorías, distancia, SpO2 y entrenamientos) únicamente para sincronizarlos con tu servidor privado de Nexus OS y mostrar tus métricas personales."
            textSize = 14f
            setTextColor(Color.parseColor("#8E8E93"))
        }

        layout.addView(title)
        layout.addView(body)
        setContentView(layout)
    }
}
