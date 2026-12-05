import {EDI_notify_theme_changed, EDI_set_priorToLastJump_state, EDI_init, EDI_encoder, EDI_decoder_CUSTOM, set_EDI_styleBuffer, EDI_render_request, EDI_moveCursor_position, EDI_textSourceIdentifier, EDI_getFinalizedEditsAndRawSaveFileData} from './editorGlobal_edit.js'
import {DIALOG_show} from './dialogGlobal.js'
import {DIALOG_Debug_Refresh, FindAll_dialog_was_resized_or_moved} from './dialogImplementationsGlobal.js'
import {AUTOCOMPLETE_setData} from './autocompleteGlobal.js'
import { onThemeChange, set_colors_to_dark } from './colors.js'

export let shouldUseCSharpToSaveFileWhenPossible = false;
export function set_shouldUseCSharpToSaveFileWhenPossible(value) {
    shouldUseCSharpToSaveFileWhenPossible = value;
}

export let app_isDark = true;
export function SET_app_isDark(value) {
    app_isDark = value;
}
/**
 * This value ought to be an int (no decimal places) due to its high frequency usage in drawing UI,
 * and visually this having decimal places being of little to no value to the user when you could just ceil whatever height measurement you get.
 * 
 * TODO: (speculation) I've never liked saying "line height" I believe that deals with the vertical alignment of text within some container is "line height" a good wording.
 * */
export let app_lineHeight = 0;

export let app_lineHeightWithPx = '';

/**
 * Connect to the single threaded C# console app (custom language server)
 * 
 * TODO: You need to be careful about a congested websocket buffer...
 * ...you say you want to remove the async logic because TCP will...
 * ...guarantee byte delivery in order...
 * ...and single threaded server means each message is only ever handled in order...
 * ...you perhaps need to coallesce or flush or etc... just keep this in mind.
 */
let socket = null;

let send_buffer_capacity = 1024;
let send_buffer = new Uint8Array(send_buffer_capacity);

/**
 * the max amount of digits in a uint32 is 10,
 * the message kind is 1 byte
 * the delimiter from kind to byteLength of content is 1 byte '_'
 * the delimiter from byteLengthOfContent to content is 1 byte '_'
 */
let send_buffer_maximum_byteLength_not_countingDataItself = 13;
/** TODO: idk maybe you have multiple parameters so this is just thoughtlessly being made incase you have 13 intra_content_parameters, if you have 14 you can crash? */
let PADDED_send_buffer_maximum_byteLength_not_countingDataItself = send_buffer_maximum_byteLength_not_countingDataItself * 2;

let send_id = 0;

let mostRecent_kind = 0;

init();

// Example function to send your transaction buffer
function sendTransaction_MessageKind_string(messageString) {
    if (!socket || socket.readyState !== WebSocket.OPEN) { return; }
    if ((messageString.length + PADDED_send_buffer_maximum_byteLength_not_countingDataItself) > send_buffer_capacity) {
        // TODO: if you overflow this bad etc... i.e.: like correctly resize the send_buffer or something
        send_buffer_capacity = messageString.length + PADDED_send_buffer_maximum_byteLength_not_countingDataItself + 23;
        send_buffer = new Uint8Array(send_buffer_capacity);
    }
    const buf = send_buffer;
    let index = 0;

    // message kind
    mostRecent_kind = 1;
    buf[index++] = 49; // '1'
    buf[index++] = 95; // '_'

    // message byte length
    const pathByteLength = EDI_decoder_CUSTOM.getUtf8ByteLength(messageString);
    index = EDI_decoder_CUSTOM.writeAsciiUint(buf, index, pathByteLength);
    buf[index++] = 95; // '_' (delimiter)

    // message content
    index = EDI_decoder_CUSTOM.writeUtf8String(buf, index, messageString);

    socket.send(buf.subarray(0, index));
}

/** TODO: This is likely to have a race condition issue because Anything other than sending the exact same bytes that the editor read from the OS is likely to have a race condition issue */
export function sendTransaction_MessageKind_textDocument_didOpen(filePath) {
    if (!socket || socket.readyState !== WebSocket.OPEN) { return; }
    if ((filePath.length + PADDED_send_buffer_maximum_byteLength_not_countingDataItself) > send_buffer_capacity) {
        // TODO: if you overflow this bad etc... i.e.: like correctly resize the send_buffer or something
        send_buffer_capacity = filePath.length + PADDED_send_buffer_maximum_byteLength_not_countingDataItself + 23;
        send_buffer = new Uint8Array(send_buffer_capacity);
    }
    const buf = send_buffer;
    let index = 0;

    // message kind
    mostRecent_kind = 2;
    buf[index++] = 50; // '2' (message kind)
    buf[index++] = 95; // '_' (delimiter)

    // message byte length
    const pathByteLength = EDI_decoder_CUSTOM.getUtf8ByteLength(filePath);
    index = EDI_decoder_CUSTOM.writeAsciiUint(buf, index, pathByteLength);
    buf[index++] = 95; // '_' (delimiter)

    // message content
    index = EDI_decoder_CUSTOM.writeUtf8String(buf, index, filePath);

    socket.send(buf.subarray(0, index));
}

export function sendTransaction_MessageKind_textDocument_definition(positionIndex) {
    if (!socket || socket.readyState !== WebSocket.OPEN) { return; }
    const buf = send_buffer;
    let index = 0;
    
    // message kind
    mostRecent_kind = 3;
    buf[index++] = 51; // '3'
    buf[index++] = 95; // '_'

    // message byte length
    const digitCount = uintDigitCount(positionIndex);
    index = EDI_decoder_CUSTOM.writeAsciiUint(buf, index, digitCount);
    buf[index++] = 95; // '_'

    // message content
    index = EDI_decoder_CUSTOM.writeAsciiUint(buf, index, positionIndex);

    socket.send(buf.subarray(0, index));
}

export function sendTransaction_MessageKind_custom_editorGetNodesAdjacentToCursor(positionIndex) {
    if (!socket || socket.readyState !== WebSocket.OPEN) { return; }
    const buf = send_buffer;
    let index = 0;
    
    // message kind
    mostRecent_kind = 4;
    buf[index++] = 52; // '4'
    buf[index++] = 95; // '_'

    // message byte length
    const digitCount = uintDigitCount(positionIndex);
    index = EDI_decoder_CUSTOM.writeAsciiUint(buf, index, digitCount);
    buf[index++] = 95; // '_'

    // message content
    index = EDI_decoder_CUSTOM.writeAsciiUint(buf, index, positionIndex);

    socket.send(buf.subarray(0, index));
}

export function sendTransaction_MessageKind_custom_saveFile() {
    if (!socket || socket.readyState !== WebSocket.OPEN) { return; }
    const buf = send_buffer;
    let index = 0;
    
    // message kind
    mostRecent_kind = 5;
    buf[index++] = 53; // '5'
    buf[index++] = 95; // '_'

    socket.send(buf.subarray(0, index));
}

export function sendTransaction_MessageKind_custom_edit_InsertLtr(positionIndex, bytes) {
    if (!socket || socket.readyState !== WebSocket.OPEN) { return; }
    if ((bytes.length + PADDED_send_buffer_maximum_byteLength_not_countingDataItself) > send_buffer_capacity) {
        // TODO: if you overflow this bad etc... i.e.: like correctly resize the send_buffer or something
        send_buffer_capacity = bytes.length + PADDED_send_buffer_maximum_byteLength_not_countingDataItself + 23;
        send_buffer = new Uint8Array(send_buffer_capacity);
    }
    const buf = send_buffer;
    let index = 0;
    
    // message kind
    mostRecent_kind = 6;
    buf[index++] = 54; // '6'
    buf[index++] = 95; // '_'

    // message byte length
    // message byte length (positionIndex)
    const digitCount_positionIndex = uintDigitCount(positionIndex);
    // message byte length (_)
    const byteLength_separate_positionIndex_from_length = 1;
    // message byte length (bytes)
    const length_of_bytes = bytes.length;
    index = EDI_decoder_CUSTOM.writeAsciiUint(buf, index, digitCount_positionIndex + byteLength_separate_positionIndex_from_length + length_of_bytes);
    buf[index++] = 95; // '_'

    // message content
    // message content (positionIndex)
    index = EDI_decoder_CUSTOM.writeAsciiUint(buf, index, positionIndex);
    buf[index++] = 95; // '_'
    // message content (inserted bytes)
    buf.set(bytes, index);
    index += length_of_bytes;

    socket.send(buf.subarray(0, index));
}

export function sendTransaction_MessageKind_custom_edit_Remove(positionIndex, length) {
    if (!socket || socket.readyState !== WebSocket.OPEN) { return; }
    const buf = send_buffer;
    let index = 0;
    
    // message kind
    mostRecent_kind = 7;
    buf[index++] = 55; // '7'
    buf[index++] = 95; // '_'

    // message byte length
    // message byte length (positionIndex)
    const digitCount_positionIndex = uintDigitCount(positionIndex);
    // message byte length (_)
    const byteLength_separate_positionIndex_from_length = 1;
    // message byte length (length)
    const digitCount_length = uintDigitCount(length);
    index = EDI_decoder_CUSTOM.writeAsciiUint(buf, index, digitCount_positionIndex + byteLength_separate_positionIndex_from_length + digitCount_length);
    buf[index++] = 95; // '_'

    // message content
    // message content (start positionIndex of removal)
    index = EDI_decoder_CUSTOM.writeAsciiUint(buf, index, positionIndex);
    buf[index++] = 95; // '_'
    // message content (length of removal)
    index = EDI_decoder_CUSTOM.writeAsciiUint(buf, index, length);

    socket.send(buf.subarray(0, index)); // Sends raw binary data
}

export function sendTransaction_MessageKind_custom_autocomplete(positionIndex) {
    if (!socket || socket.readyState !== WebSocket.OPEN) { return; }
    const buf = send_buffer;
    let index = 0;
    
    // message kind
    mostRecent_kind = 8;
    buf[index++] = 56; // '8'
    buf[index++] = 95; // '_'

    // message byte length
    const digitCount = uintDigitCount(positionIndex);
    index = EDI_decoder_CUSTOM.writeAsciiUint(buf, index, digitCount);
    buf[index++] = 95; // '_'

    // message content
    index = EDI_decoder_CUSTOM.writeAsciiUint(buf, index, positionIndex);

    socket.send(buf.subarray(0, index)); // Sends raw binary data
}

function uintDigitCount(uint) {
    // Zero-allocation decimal digit count for unsigned 32-bit integer
    // woah this is unreachable code when you put a newline after 'return' assumedly that semicolon automation logic dictates this?
    return uint < 10 ? 1 :
        uint < 100 ? 2 :
        uint < 1000 ? 3 :
        uint < 10000 ? 4 :
        uint < 100000 ? 5 :
        uint < 1000000 ? 6 :
        uint < 10000000 ? 7 :
        uint < 100000000 ? 8 :
        uint < 1000000000 ? 9 : 10;
}

// Goal is to use the same wording as LSP where possible for clarity of communication.
//const MessageKind_string = 1;
//const MessageKind_textDocument_didOpen = 2;
//const MessageKind_textDocument_definition = 3;
//const MessageKind_custom_editorGetNodesAdjacentToCursor = 4;
//const MessageKind_custom_saveFile = 5;
//const MessageKind_custom_edit_InsertLtr = 6;
//const MessageKind_custom_edit_Remove = 7;
//const MessageKind_custom_autocomplete = 8;

// The save can actually be done from the C# code.
// (from whichever it is more sensible to do from I mean)
// (cause I presume the UI would have the most overhead and that C# would recover from the GC overhead of a save much faster.)

function init() {

    onThemeChange(EDI_notify_theme_changed);
    set_colors_to_dark();
    
    document
        .getElementById('HEADER_buttonSettings')
        .addEventListener('click', HEADER_buttonSettings_onClick);

    //window.myAPI.onMessage(window_myAPI_onMessage);

    //const EDI_gotoF_button = document.getElementById('EDI_gotoF');
    //EDI_gotoF_button.addEventListener('click', window.myAPI.editorDocumentSymbolsRequest);
    document.body.addEventListener('keydown', documentBody_onKeyDown);

    try {
        // 2. Assign without re-declaring 'let' or 'const' inside the block
        const tempSocket = new WebSocket('ws://127.0.0.1:8080');
        tempSocket.binaryType = 'arraybuffer';
        tempSocket.onmessage = APP_socket_onmessage; // Standard message handler

        // 3. Handle asynchronous connection drops / offline states
        tempSocket.onerror = cleanupSocket;
        tempSocket.onclose = cleanupSocket;

        // Commit to the scoped variable only if creation didn't throw synchronously
        socket = tempSocket; 
    }
    catch (error) {
        // Catches synchronous errors like malformed URLs
        socket = null;
    }

    requestAnimationFrame(APP_render_init);
}

function cleanupSocket() {
    if (socket) {
        socket.onmessage = null;
        socket.onerror = null;
        socket.onclose = null;
        socket = null; // Now it is safely null for the rest of your app
    }
}

function APP_socket_onmessage(event) {
    let view;
        
    if (typeof event.data === 'string' && event.data.length > 0) {
        if (mostRecent_kind === 3) {
            EDI_set_priorToLastJump_state();
            EDI_moveCursor_position(Number(event.data));
        }
        else if (mostRecent_kind === 4) {
            DIALOG_Debug_Refresh(JSON.parse(event.data));
        }
        else if (mostRecent_kind === 8) {
            let nodes = JSON.parse(event.data);
            let aaa = 2;
            AUTOCOMPLETE_setData(nodes);
        }
        else {
            // If the server sent it as text, convert text to a Uint8Array
            view = Uint8Array.fromBase64(event.data);
            set_EDI_styleBuffer(view);
            
            EDI_render_request(15 /*RenderKind.SyntaxHighlighting: 15*/);
        }
    }
    else if (event.data instanceof ArrayBuffer) {
        // If it's a true binary buffer
        view = new Uint8Array(event.data);
    }
}

/**
 * TODO: "Nothing stops you" from interacting with the UI thus it is possible to do things pre-initialization? TODO: Don't let this be the case?
 */
function APP_render_init() {
    APP_measureLineHeightAndCharacterWidth();
    EDI_init();
}

function APP_measureLineHeightAndCharacterWidth() {
    const measureElement = document.getElementById('EDI_debug');
    let rect = measureElement.getBoundingClientRect();
    app_lineHeight = Math.ceil(rect.height);
    app_lineHeightWithPx = app_lineHeight + 'px';
}

//async function window_myAPI_onMessage(data) {
//    switch (data.method) {
//        case 'window/showMessage':
//            alert(`${data.result.type}: ${data.result.message}`);
//            break;
//    }
//}

/** TODO: This function doesn't work, it broke when changing to the import/export rather than one file */
async function documentBody_onKeyDown_saveFileAs(rawData) {
    const result = await window.myAPI.editorSaveFileAs(rawData.uint8arrayTextBytes, rawData.countOfBytesInUse, rawData.lineEndString, rawData.fileStartsWithBom);
    if (result.success) {
        EDI_textSourceIdentifier = result.absolutePath;
        EDI_FORMATTED_textSourceIdentifier = result.formattedAbsolutePath;
    }
}

function documentBody_onKeyDown(event) {
    switch (event.key) {
        case 's':
        case 'S':
            if (!event.ctrlKey) return;

            const unvalidatedAbsolutePath = EDI_textSourceIdentifier;
            const rawData = EDI_getFinalizedEditsAndRawSaveFileData();

            if (rawData.uint8arrayTextBytes) {
                event.preventDefault();
                event.stopPropagation();
                if (unvalidatedAbsolutePath === null) {
                    documentBody_onKeyDown_saveFileAs(rawData);
                }
                else if (shouldUseCSharpToSaveFileWhenPossible && socket && socket.readyState === WebSocket.OPEN) {
                    sendTransaction_MessageKind_custom_saveFile();
                }
                else {
                    window.myAPI.editorSaveFile(unvalidatedAbsolutePath, rawData.uint8arrayTextBytes, rawData.countOfBytesInUse, rawData.lineEndString, rawData.fileStartsWithBom);
                }
            }
            return;
        case 'F':
            if (!event.ctrlKey) return;
            DIALOG_show(1 /*DialogKind.FindAll: 1*/, FindAll_dialog_was_resized_or_moved, null);
        case 'Escape':
            const editor = document.getElementById('EDI_imeInput');
            if (editor) {
                editor.focus();
            }
            return;
        case 'e':
            if (event.altKey) {
                EXPLORER_setShow(true);
                const EXPLORER_Element = document.getElementById('EXPLORER');
                if (EXPLORER_Element.children.length === 1) {
                    EXPLORER_Element.children[0].focus();
                }
            }
            return;
        case 'E':
            if (event.altKey && event.shiftKey) {
                const editor = document.getElementById('EDI_imeInput');
                if (editor) {
                    editor.focus();
                    EXPLORER_setShow(false);
                }
            }
            return;
        case 'd':
            if (event.altKey) {
                const dialogCloseButton = document.getElementById('DIALOG_closeButton');
                if (dialogCloseButton) {
                    dialogCloseButton.focus();
                }
            }
            return;
        case 'h':
            if (event.altKey) {
                const settingsButton = document.getElementById('HEADER_buttonSettings');
                if (settingsButton) {
                    settingsButton.focus();
                }
            }
            return;
    }
}

function HEADER_buttonSettings_onClick() {
    DIALOG_show(2 /*DialogKind.Settings: 2*/, null, null);
}

function DocumentSymbol_debug_onClick() {
}
