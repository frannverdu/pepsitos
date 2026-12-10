import { computed, reactive } from 'vue';

const TOKEN_KEY = 'finanzas_token';
const USER_KEY = 'finanzas_user';

const state = reactive({
    token: localStorage.getItem(TOKEN_KEY) || null,
    user: JSON.parse(localStorage.getItem(USER_KEY) || 'null')
});

export const useAuthStore = () => {
    const isAuthenticated = computed(() => !!state.token);
    const user = computed(() => state.user);
    const token = computed(() => state.token);

    const setAuth = (tokenValue, userValue) => {
        state.token = tokenValue;
        state.user = userValue;
        if (tokenValue) {
            localStorage.setItem(TOKEN_KEY, tokenValue);
            localStorage.setItem(USER_KEY, JSON.stringify(userValue));
        } else {
            localStorage.removeItem(TOKEN_KEY);
            localStorage.removeItem(USER_KEY);
        }
    };

    const setUser = (userValue) => setAuth(state.token, userValue);
    const logout = () => setAuth(null, null);

    return { state, isAuthenticated, user, token, setAuth, setUser, logout };
};
