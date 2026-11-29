class AaaApp {
    constructor() {
        this.isDark = true;
        /**
         * This value ought to be an int (no decimal places) due to its high frequency usage in drawing UI,
         * and visually this having decimal places being of little to no value to the user when you could just ceil whatever height measurement you get.
         * 
         * TODO: (speculation) I've never liked saying "line height" I believe that deals with the vertical alignment of text within some container is "line height" a good wording.
         * */
        this.lineHeight = 0;
        this.lineHeight = 1;
        this.lineHeight = 2;

        this.lineHeightWithPx = '';
    }
}