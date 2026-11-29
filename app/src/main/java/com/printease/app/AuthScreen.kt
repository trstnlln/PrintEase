package com.printease.app

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

@Composable
fun AuthContent(
    demo: Boolean,
    busy: Boolean,
    error: String?,
    onDemo: (Boolean) -> Unit,
    onAuth: (String, String, String?) -> Unit,
    onReset: (String) -> Unit,
    onGoogle: () -> Unit = {},
    dark: Boolean = isSystemInDarkTheme(),
    onToggleTheme: (() -> Unit)? = null,
) {
    var register by rememberSaveable { mutableStateOf(false) }
    var name by rememberSaveable { mutableStateOf("") }
    var email by rememberSaveable { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var visible by remember { mutableStateOf(false) }
    Column(
        Modifier.widthIn(max = 520.dp)
            .fillMaxHeight()
            .verticalScroll(rememberScrollState())
            .padding(24.dp),
        verticalArrangement = Arrangement.spacedBy(20.dp),
    ) {
        Row(
            Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Brand()
            onToggleTheme?.let { ThemeModeButton(dark, it) }
        }
        Spacer(Modifier.height(16.dp))
        Eyebrow("YOUR CAMPUS. YOUR TIME.")
        Text(
            "Great prints.\nLess waiting.",
            style =
                MaterialTheme.typography.headlineLarge.copy(
                    fontSize = 42.sp,
                    lineHeight = 47.sp,
                    letterSpacing = (-1.5).sp,
                ),
        )
        Text(
            "Submit your PDF, follow the queue, and pick up when it’s ready.",
            style = MaterialTheme.typography.bodyLarge,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        if (error != null) Text(error, color = MaterialTheme.colorScheme.error)
        if (demo)
            Panel(Modifier.fillMaxWidth()) {
                Eyebrow("EXPLORE PRINTEASE")
                Text(
                    "A smoother print day starts here.",
                    style = MaterialTheme.typography.titleLarge,
                )
                Text(
                    "Try both sides of the nearby print shop. Demo orders stay on this device.",
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                PrimaryButton(
                    "Continue as customer",
                    { onDemo(false) },
                    Modifier.fillMaxWidth(),
                    icon = Icons.Default.School,
                )
                PressOutlinedButton(
                    { onDemo(true) },
                    Modifier.fillMaxWidth().heightIn(min = 52.dp),
                    shape = RoundedCornerShape(16.dp),
                ) {
                    Icon(Icons.Default.Storefront, null)
                    Spacer(Modifier.width(8.dp))
                    Text("Explore the shop workspace")
                }
                Text(
                    "Demo mode · No real accounts or uploads to Firebase",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        else
            Panel(Modifier.fillMaxWidth()) {
                Text(
                    if (register) "Create your account" else "Welcome back",
                    style = MaterialTheme.typography.titleLarge,
                )
                PressOutlinedButton(
                    onClick = onGoogle,
                    enabled = !busy,
                    modifier = Modifier.fillMaxWidth().heightIn(min = 52.dp),
                    shape = RoundedCornerShape(16.dp),
                    colors =
                        ButtonDefaults.outlinedButtonColors(
                            containerColor = Color.White,
                            contentColor = Color(0xFF1F1F1F),
                        ),
                    border = BorderStroke(1.dp, Color(0xFF747775)),
                ) {
                    Image(
                        androidx.compose.ui.res.painterResource(R.drawable.ic_google),
                        null,
                        Modifier.size(20.dp),
                    )
                    Spacer(Modifier.width(12.dp))
                    Text("Continue with Google")
                }
                Text(
                    "Use your Google account. No PrintEase password needed.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    HorizontalDivider(Modifier.weight(1f))
                    Text("or use email", style = MaterialTheme.typography.bodySmall)
                    HorizontalDivider(Modifier.weight(1f))
                }
                if (register)
                    OutlinedTextField(
                        name,
                        { name = it.take(200) },
                        Modifier.fillMaxWidth(),
                        label = { Text("Full name") },
                        singleLine = true,
                        enabled = !busy,
                    )
                OutlinedTextField(
                    email,
                    { email = it },
                    Modifier.fillMaxWidth(),
                    label = { Text("Email address") },
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email),
                    enabled = !busy,
                )
                OutlinedTextField(
                    password,
                    { password = it },
                    Modifier.fillMaxWidth(),
                    label = { Text("Password") },
                    singleLine = true,
                    enabled = !busy,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password),
                    visualTransformation =
                        if (visible) VisualTransformation.None else PasswordVisualTransformation(),
                    trailingIcon = {
                        PressIconButton({ visible = !visible }) {
                            Icon(
                                if (visible) Icons.Default.VisibilityOff
                                else Icons.Default.Visibility,
                                if (visible) "Hide password" else "Show password",
                            )
                        }
                    },
                    supportingText = { if (register) Text("At least 8 characters") },
                )
                PrimaryButton(
                    if (busy) "Please wait…" else if (register) "Create account" else "Sign in",
                    { onAuth(email, password, if (register) name else null) },
                    Modifier.fillMaxWidth(),
                    !busy,
                )
                if (!register)
                    PressTextButton({ onReset(email) }, enabled = !busy) { Text("Reset password") }
                PressTextButton(
                    {
                        register = !register
                        password = ""
                    },
                    enabled = !busy,
                ) {
                    Text(
                        if (register) "Already registered? Sign in"
                        else "New here? Create an account"
                    )
                }
            }
        Text(
            "Print online · Collect near BSU Alangilan",
            Modifier.align(Alignment.CenterHorizontally),
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
    }
}
