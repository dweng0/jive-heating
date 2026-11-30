package heating.house

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import java.io.File
import java.io.RandomAccessFile
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.nio.file.Files
import java.nio.file.StandardCopyOption
import java.time.Instant

/**
 * The one uploaded house model, a GLB file in the data folder beside the database. It is somebody's home, so it lives
 * only there: never in the web app or the repository.
 */
class HouseModelStore(dbPath: String) {
    val file: File = File("$dbPath.house.glb").absoluteFile

    init {
        // Part-written uploads left by a crash or power cut.
        file.parentFile?.listFiles { f -> f.name.startsWith("${file.name}.part-") }?.forEach { it.delete() }
    }

    fun exists() = file.isFile

    val size: Long get() = file.length()

    val uploadedAt: Instant get() = Instant.ofEpochMilli(file.lastModified())

    /** Where an upload is written while it arrives. */
    fun partFile(uploadId: String) = File("${file.path}.part-$uploadId")

    /** Put a checked upload in place of whatever model was there. */
    fun install(part: File) {
        check(!file.isDirectory) { "${file.name} is a folder" }
        Files.move(part.toPath(), file.toPath(), StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE)
    }

    fun remove() {
        Files.deleteIfExists(file.toPath())
    }
}

/** Checks that a file is a glTF 2.0 binary which needs nothing outside itself. */
object Glb {
    private const val MAGIC = 0x46546C67
    private const val JSON_CHUNK = 0x4E4F534A
    private const val MAX_JSON = 32 * 1024 * 1024

    /** Why [file] is refused, in words for the person uploading it, or null when it is acceptable. */
    fun problem(file: File): String? = RandomAccessFile(file, "r").use { f ->
        val length = f.length()
        if (length < 20) return "this is not a GLB file (binary glTF)"
        val header = ByteArray(20).also { f.readFully(it) }.let { ByteBuffer.wrap(it).order(ByteOrder.LITTLE_ENDIAN) }
        if (header.getInt(0) != MAGIC) return "this is not a GLB file (binary glTF); OBJ and other formats are not accepted"
        if (header.getInt(4) != 2) return "only glTF 2.0 GLB files are accepted"
        if (header.getInt(8).toUInt().toLong() != length) return "the file is incomplete or damaged: its length does not match its header"
        val jsonLength = header.getInt(12).toUInt().toLong()
        if (header.getInt(16) != JSON_CHUNK || jsonLength > MAX_JSON || 20 + jsonLength > length) return "the GLB file is damaged: its description cannot be read"
        val bytes = ByteArray(jsonLength.toInt()).also { f.readFully(it) }
        val doc = runCatching { Json.parseToJsonElement(bytes.decodeToString().trim()) as JsonObject }.getOrNull()
            ?: return "the GLB file is damaged: its description cannot be read"
        val version = ((doc["asset"] as? JsonObject)?.get("version") as? JsonPrimitive)?.content
        if (version?.startsWith("2") != true) return "only glTF 2.0 GLB files are accepted"
        val outside = listOf("buffers", "images").any { list ->
            (doc[list] as? JsonArray).orEmpty().any { item ->
                val uri = ((item as? JsonObject)?.get("uri") as? JsonPrimitive)?.content
                uri != null && !uri.startsWith("data:")
            }
        }
        if (outside) "the GLB refers to a file or web address outside itself; export it with its textures inside" else null
    }
}
