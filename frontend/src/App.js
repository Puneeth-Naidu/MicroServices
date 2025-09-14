import React, { useState, useEffect } from 'react';
import { Star, User, Award, TrendingUp, Clock, CheckCircle, LogOut, RefreshCw } from 'lucide-react';

const API_BASE_URLS = {
  user: process.env.REACT_APP_USER_SERVICE_URL || 'http://localhost:3001',
  ratings: process.env.REACT_APP_RATINGS_SERVICE_URL || 'http://localhost:3002',
  reviews: process.env.REACT_APP_REVIEWS_SERVICE_URL || 'http://localhost:3003',
  loyalty: process.env.REACT_APP_LOYALTY_SERVICE_URL || 'http://localhost:3004'
};

// Utility function for API calls
const apiCall = async (url, options = {}) => {
  const response = await fetch(url, {
    headers: {
      'Content-Type': 'application/json',
      ...options.headers
    },
    ...options
  });

  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.error || 'API call failed');
  }

  return data;
};

// Login Component
const Login = ({ onLogin }) => {
  const [credentials, setCredentials] = useState({ username: '', password: '' });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleInputChange = (field, value) => {
    setCredentials(prev => ({ ...prev, [field]: value }));
    if (error) setError(''); // Clear error when user starts typing
  };

  const handleSubmit = async () => {
    if (!credentials.username || !credentials.password) {
      setError('Please enter both username and password');
      return;
    }

    setLoading(true);
    setError('');

    try {
      const data = await apiCall(`${API_BASE_URLS.user}/api/login`, {
        method: 'POST',
        body: JSON.stringify(credentials)
      });

      localStorage.setItem('token', data.token);
      localStorage.setItem('user', JSON.stringify(data.user));
      onLogin(data.user, data.token);
    } catch (error) {
      setError(error.message);
    } finally {
      setLoading(false);
    }
  };

  const handleKeyPress = (e) => {
    if (e.key === 'Enter') {
      handleSubmit();
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-500 to-purple-600 flex items-center justify-center p-4">
      <div className="bg-white rounded-lg shadow-xl p-8 w-full max-w-md">
        <div className="text-center mb-8">
          <div className="w-16 h-16 bg-blue-100 rounded-full flex items-center justify-center mx-auto mb-4">
            <Star className="w-8 h-8 text-blue-600" />
          </div>
          <h1 className="text-3xl font-bold text-gray-800 mb-2">MMT Reviews</h1>
          <p className="text-gray-600">Sign in to rate and review services</p>
        </div>

        <div className="space-y-6">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">Username</label>
            <input
              type="text"
              required
              className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              value={credentials.username}
              onChange={(e) => handleInputChange('username', e.target.value)}
              onKeyPress={handleKeyPress}
              placeholder="Enter username"
              disabled={loading}
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">Password</label>
            <input
              type="password"
              required
              className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              value={credentials.password}
              onChange={(e) => handleInputChange('password', e.target.value)}
              onKeyPress={handleKeyPress}
              placeholder="Enter password"
              disabled={loading}
            />
          </div>

          {error && (
            <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-md text-sm">
              {error}
            </div>
          )}

          <button
            onClick={handleSubmit}
            disabled={loading}
            className="w-full bg-blue-500 hover:bg-blue-600 disabled:bg-blue-300 text-white font-medium py-2 px-4 rounded-md transition duration-200 flex items-center justify-center"
          >
            {loading ? (
              <>
                <RefreshCw className="w-4 h-4 mr-2 animate-spin" />
                Signing in...
              </>
            ) : (
              'Sign In'
            )}
          </button>
        </div>
      </div>
    </div>
  );
};

// Star Rating Component
const StarRating = ({ rating, onRatingChange, readonly = false, size = 'w-6 h-6' }) => {
  const [hover, setHover] = useState(0);

  return (
    <div className="flex space-x-1">
      {[1, 2, 3, 4, 5].map((star) => (
        <Star
          key={star}
          className={`${size} cursor-pointer transition-colors ${star <= (hover || rating)
              ? 'fill-yellow-400 text-yellow-400'
              : 'text-gray-300 hover:text-yellow-200'
            } ${readonly ? 'cursor-default' : ''}`}
          onClick={() => !readonly && onRatingChange && onRatingChange(star)}
          onMouseEnter={() => !readonly && setHover(star)}
          onMouseLeave={() => !readonly && setHover(0)}
        />
      ))}
      {rating > 0 && (
        <span className="ml-2 text-sm text-gray-600">({rating}/5)</span>
      )}
    </div>
  );
};

// Service Card Component
const ServiceCard = ({ service, user, token, onPointsUpdate }) => {
  const [rating, setRating] = useState(0);
  const [review, setReview] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState({ rating: false, review: false });
  const [error, setError] = useState('');
  const [showReviewForm, setShowReviewForm] = useState(false);

  const handleRatingSubmit = async () => {
    if (rating === 0) {
      setError('Please select a rating');
      return;
    }

    setSubmitting(true);
    setError('');

    try {
      await apiCall(`${API_BASE_URLS.ratings}/api/ratings`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          userId: user.id,
          bookingId: service.booking_id,
          serviceId: service.service_id,
          rating
        })
      });

      setSubmitted(prev => ({ ...prev, rating: true }));
      setRating(0);

      // Update points in parent component
      if (onPointsUpdate) {
        setTimeout(() => onPointsUpdate(), 1000);
      }
    } catch (error) {
      setError(error.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleReviewSubmit = async () => {
    if (review.trim().length < 10) {
      setError('Review must be at least 10 characters long');
      return;
    }

    if (!user || !user.id) {
      setError('User information not available. Please refresh the page.');
      return;
    }

    if (!service || !service.booking_id || !service.service_id) {
      setError('Service information not available. Please refresh the page.');
      return;
    }

    setSubmitting(true);
    setError('');

    const requestData = {
      userId: Number(user.id),                 // backend expects Number
      bookingId: Number(service.booking_id),   // ensure Number
      serviceId: Number(service.service_id),   // ensure Number
      reviewText: review.trim()
    };

    console.log('Submitting review with data:', requestData);
    console.log('API URL:', `${API_BASE_URLS.reviews}/api/reviews`);

    try {
      const result = await apiCall(`${API_BASE_URLS.reviews}/api/reviews`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',   // ✅ REQUIRED
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify(requestData)
      });

      console.log('Review submission successful:', result);
      setSubmitted(prev => ({ ...prev, review: true }));
      setReview('');
      setShowReviewForm(false);

      if (onPointsUpdate) {
        setTimeout(() => onPointsUpdate(), 1000);
      }
    } catch (error) {
      console.error('Review submission error:', error);
      setError(`Failed to submit review: ${error.message}`);
    } finally {
      setSubmitting(false);
    }
  };


  const getServiceIcon = (type) => {
    const icons = {
      hotel: '🏨',
      flight: '✈️',
      bus: '🚌',
      train: '🚆'
    };
    return icons[type] || '📋';
  };

  const getServiceTypeColor = (type) => {
    const colors = {
      hotel: 'bg-purple-100 text-purple-800',
      flight: 'bg-blue-100 text-blue-800',
      bus: 'bg-green-100 text-green-800',
      train: 'bg-orange-100 text-orange-800'
    };
    return colors[type] || 'bg-gray-100 text-gray-800';
  };

  return (
    <div className="bg-white rounded-lg shadow-md hover:shadow-lg transition-shadow duration-200 p-6 border border-gray-200">
      <div className="flex items-start justify-between mb-4">
        <div className="flex items-center space-x-3">
          <div className="text-3xl">{getServiceIcon(service.service_type)}</div>
          <div>
            <h3 className="text-lg font-semibold text-gray-800">{service.service_name}</h3>
            <span className={`inline-block px-2 py-1 rounded-full text-xs font-medium capitalize ${getServiceTypeColor(service.service_type)}`}>
              {service.service_type}
            </span>
            <p className="text-xs text-gray-500 mt-1">Booking: {service.booking_reference}</p>
            <p className="text-xs text-gray-400">
              {new Date(service.booking_date).toLocaleDateString()}
            </p>
          </div>
        </div>

        <div className="flex flex-col items-end space-y-1">
          {service.has_rating && (
            <div className="flex items-center space-x-1 text-green-600">
              <CheckCircle className="w-4 h-4" />
              <span className="text-xs font-medium">Rated</span>
            </div>
          )}
          {(submitted.rating || submitted.review) && (
            <div className="flex items-center space-x-1 text-blue-600">
              <Star className="w-4 h-4" />
              <span className="text-xs font-medium">Updated</span>
            </div>
          )}
        </div>
      </div>

      <p className="text-sm text-gray-600 mb-4 line-clamp-2">{service.description}</p>

      {/* Rating Section */}
      {!service.has_rating && !submitted.rating && (
        <div className="mb-4 p-4 bg-gray-50 rounded-lg">
          <label className="block text-sm font-medium text-gray-700 mb-3">Rate this service:</label>
          <div className="flex items-center space-x-4 mb-3">
            <StarRating rating={rating} onRatingChange={setRating} />
          </div>
          <button
            onClick={handleRatingSubmit}
            disabled={submitting || rating === 0}
            className="w-full bg-blue-500 hover:bg-blue-600 disabled:bg-gray-300 text-white font-medium py-2 px-4 rounded-md transition duration-200 text-sm"
          >
            {submitting ? 'Submitting Rating...' : `Submit ${rating}-Star Rating`}
          </button>
        </div>
      )}

      {/* Review Section */}
      <div className="pt-4 border-t border-gray-200">
        {!showReviewForm && !submitted.review ? (
          <button
            onClick={() => setShowReviewForm(true)}
            className="w-full bg-green-500 hover:bg-green-600 text-white font-medium py-2 px-4 rounded-md transition duration-200 text-sm"
          >
            Write a Review
          </button>
        ) : showReviewForm ? (
          <div className="space-y-3">
            <label className="block text-sm font-medium text-gray-700">Write your review:</label>
            <textarea
              value={review}
              onChange={(e) => setReview(e.target.value)}
              placeholder="Share your experience with this service... (minimum 10 characters)"
              className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-green-500 focus:border-transparent resize-none"
              rows={4}
              maxLength={1000}
              disabled={submitting}
            />
            <div className="flex items-center justify-between">
              <span className={`text-xs ${review.length > 1000 ? 'text-red-500' : 'text-gray-500'}`}>
                {review.length}/1000 characters
              </span>
              <div className="flex space-x-2">
                <button
                  onClick={() => {
                    setShowReviewForm(false);
                    setReview('');
                    setError('');
                  }}
                  disabled={submitting}
                  className="bg-gray-300 hover:bg-gray-400 disabled:bg-gray-200 text-gray-700 font-medium py-1 px-3 rounded text-sm transition duration-200"
                >
                  Cancel
                </button>
                <button
                  onClick={handleReviewSubmit}
                  disabled={submitting || review.trim().length < 10}
                  className="bg-green-500 hover:bg-green-600 disabled:bg-gray-300 text-white font-medium py-1 px-3 rounded text-sm transition duration-200"
                >
                  {submitting ? 'Submitting...' : 'Submit Review'}
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="bg-green-50 border border-green-200 text-green-700 px-3 py-2 rounded-md text-sm text-center">
            ✓ Review submitted successfully!
          </div>
        )}
      </div>

      {/* Success Messages */}
      {submitted.rating && (
        <div className="mt-4 bg-blue-50 border border-blue-200 text-blue-700 px-3 py-2 rounded-md text-sm">
          ⭐ Rating submitted successfully! Points have been added to your account.
        </div>
      )}

      {/* Error Messages */}
      {error && (
        <div className="mt-4 bg-red-50 border border-red-200 text-red-700 px-3 py-2 rounded-md text-sm">
          {error}
        </div>
      )}
    </div>
  );
};

// Stats Card Component
const StatsCard = ({ icon: Icon, title, value, subtitle, color = 'blue' }) => {
  const colorClasses = {
    blue: 'text-blue-600',
    green: 'text-green-600',
    yellow: 'text-yellow-600',
    purple: 'text-purple-600'
  };

  return (
    <div className="bg-white rounded-lg shadow-md p-6 border border-gray-200">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-sm font-medium text-gray-600">{title}</p>
          <p className={`text-3xl font-bold ${colorClasses[color]}`}>{value}</p>
          {subtitle && (
            <p className="text-sm text-gray-500 mt-1">{subtitle}</p>
          )}
        </div>
        <Icon className={`w-10 h-10 ${colorClasses[color]}`} />
      </div>
    </div>
  );
};

// Dashboard Component
const Dashboard = ({ user, token, onLogout }) => {
  const [dashboardData, setDashboardData] = useState(null);
  const [loyaltyData, setLoyaltyData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const fetchDashboardData = async () => {
    try {
      const data = await apiCall(`${API_BASE_URLS.user}/api/dashboard`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      setDashboardData(data);
    } catch (error) {
      throw new Error(`Dashboard: ${error.message}`);
    }
  };

  const fetchLoyaltyData = async () => {
    try {
      const data = await apiCall(`${API_BASE_URLS.loyalty}/api/loyalty/${user.id}`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      setLoyaltyData(data);
    } catch (error) {
      console.warn('Loyalty data unavailable:', error.message);
      // Don't throw here as loyalty service might be starting up
    }
  };

  const loadData = async (showRefreshSpinner = false) => {
    try {
      if (showRefreshSpinner) setRefreshing(true);
      else setLoading(true);

      setError('');
      await Promise.all([fetchDashboardData(), fetchLoyaltyData()]);
    } catch (error) {
      setError(error.message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  const handlePointsUpdate = async () => {
    await loadData(true);
  };

  const handleRefresh = () => {
    loadData(true);
  };

  const handleLogoutClick = () => {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    onLogout();
  };

  useEffect(() => {
    loadData();
  }, [user.id, token]);

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <RefreshCw className="w-12 h-12 animate-spin text-blue-500 mx-auto mb-4" />
          <p className="text-gray-600">Loading your dashboard...</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center p-4">
        <div className="bg-red-50 border border-red-200 text-red-700 px-6 py-4 rounded-md max-w-md text-center">
          <h3 className="font-medium mb-2">Unable to load dashboard</h3>
          <p className="text-sm mb-4">{error}</p>
          <button
            onClick={() => loadData()}
            className="bg-red-600 hover:bg-red-700 text-white px-4 py-2 rounded text-sm"
          >
            Try Again
          </button>
        </div>
      </div>
    );
  }

  const getTierColor = (tier) => {
    const colors = {
      Bronze: 'text-orange-600 bg-orange-50 border-orange-200',
      Silver: 'text-gray-600 bg-gray-50 border-gray-200',
      Gold: 'text-yellow-600 bg-yellow-50 border-yellow-200',
      Platinum: 'text-purple-600 bg-purple-50 border-purple-200'
    };
    return colors[tier] || 'text-gray-600 bg-gray-50 border-gray-200';
  };

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <header className="bg-white shadow-sm border-b border-gray-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between items-center py-4">
            <div className="flex items-center space-x-4">
              <div className="w-8 h-8 bg-blue-100 rounded-full flex items-center justify-center">
                <Star className="w-5 h-5 text-blue-600" />
              </div>
              <h1 className="text-2xl font-bold text-gray-900">MMT Reviews</h1>
              {refreshing && (
                <RefreshCw className="w-5 h-5 text-blue-500 animate-spin" />
              )}
            </div>

            <div className="flex items-center space-x-4">
              <button
                onClick={handleRefresh}
                disabled={refreshing}
                className="p-2 text-gray-500 hover:text-gray-700 rounded-md hover:bg-gray-100"
                title="Refresh data"
              >
                <RefreshCw className={`w-5 h-5 ${refreshing ? 'animate-spin' : ''}`} />
              </button>

              <div className="text-right">
                <p className="text-sm text-gray-600">Welcome back,</p>
                <p className="font-semibold text-gray-900">{dashboardData?.user?.username}</p>
              </div>

              <button
                onClick={handleLogoutClick}
                className="bg-red-500 hover:bg-red-600 text-white font-medium py-2 px-4 rounded-md transition duration-200 flex items-center space-x-2"
              >
                <LogOut className="w-4 h-4" />
                <span>Sign Out</span>
              </button>
            </div>
          </div>
        </div>
      </header>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Stats Grid */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-6 mb-8">
          <StatsCard
            icon={Award}
            title="Loyalty Points"
            value={dashboardData?.user?.loyaltyPoints || 0}
            color="blue"
          />

          <StatsCard
            icon={TrendingUp}
            title="Total Earned"
            value={loyaltyData?.totalEarned || 0}
            subtitle="All-time points"
            color="green"
          />

          <div className="bg-white rounded-lg shadow-md p-6 border border-gray-200">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-gray-600">Member Tier</p>
                <span className={`inline-block px-3 py-2 border rounded-full text-sm font-medium ${getTierColor(loyaltyData?.tier)}`}>
                  {loyaltyData?.tier || 'Bronze'}
                </span>
              </div>
              <User className="w-10 h-10 text-purple-500" />
            </div>
          </div>

          <StatsCard
            icon={Star}
            title="Services"
            value={dashboardData?.services?.length || 0}
            subtitle="Available to rate"
            color="yellow"
          />
        </div>

        {/* Services Section */}
        <div className="mb-8">
          <div className="flex items-center justify-between mb-6">
            <h2 className="text-xl font-semibold text-gray-900">Your Services</h2>
            <p className="text-sm text-gray-500">Rate and review your completed bookings</p>
          </div>

          {dashboardData?.services?.length === 0 ? (
            <div className="bg-white rounded-lg shadow-md p-12 text-center border border-gray-200">
              <Clock className="w-16 h-16 text-gray-400 mx-auto mb-4" />
              <h3 className="text-lg font-medium text-gray-900 mb-2">No Services Available</h3>
              <p className="text-gray-600 max-w-md mx-auto">
                You don't have any completed bookings available for rating and review at this time.
                Complete a booking to start earning loyalty points!
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {dashboardData?.services?.map((service) => (
                <ServiceCard
                  key={service.booking_id}
                  service={service}
                  user={dashboardData.user}
                  token={token}
                  onPointsUpdate={handlePointsUpdate}
                />
              ))}
            </div>
          )}
        </div>

        {/* Recent Activity */}
        {loyaltyData?.recentTransactions?.length > 0 && (
          <div className="bg-white rounded-lg shadow-md border border-gray-200">
            <div className="p-6 border-b border-gray-200">
              <h3 className="text-lg font-semibold text-gray-900">Recent Activity</h3>
            </div>
            <div className="p-6">
              <div className="space-y-4">
                {loyaltyData.recentTransactions.slice(0, 10).map((transaction, index) => (
                  <div key={index} className="flex items-center justify-between py-3 border-b border-gray-100 last:border-b-0">
                    <div className="flex items-center space-x-3">
                      <div className={`w-8 h-8 rounded-full flex items-center justify-center ${transaction.action === 'rating' ? 'bg-blue-100' :
                          transaction.action === 'review' ? 'bg-green-100' :
                            'bg-gray-100'
                        }`}>
                        {transaction.action === 'rating' ? (
                          <Star className="w-4 h-4 text-blue-600" />
                        ) : transaction.action === 'review' ? (
                          <User className="w-4 h-4 text-green-600" />
                        ) : (
                          <Award className="w-4 h-4 text-gray-600" />
                        )}
                      </div>
                      <div>
                        <p className="text-sm font-medium text-gray-900 capitalize">
                          {transaction.action === 'rating' ? 'Service Rating' :
                            transaction.action === 'review' ? 'Service Review' :
                              transaction.action}
                        </p>
                        <p className="text-xs text-gray-600 line-clamp-1">{transaction.reason}</p>
                      </div>
                    </div>
                    <div className="text-right">
                      <p className={`text-sm font-bold ${transaction.points > 0 ? 'text-green-600' : 'text-red-600'
                        }`}>
                        {transaction.points > 0 ? '+' : ''}{transaction.points}
                      </p>
                      <p className="text-xs text-gray-500">
                        {new Date(transaction.createdAt).toLocaleDateString()}
                      </p>
                    </div>
                  </div>
                ))}
              </div>

              {loyaltyData.recentTransactions.length > 10 && (
                <div className="mt-4 text-center">
                  <p className="text-sm text-gray-500">
                    Showing 10 of {loyaltyData.recentTransactions.length} transactions
                  </p>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

// Main App Component
const App = () => {
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(null);
  const [initializing, setInitializing] = useState(true);

  useEffect(() => {
    // Check for existing session
    const savedToken = localStorage.getItem('token');
    const savedUser = localStorage.getItem('user');

    if (savedToken && savedUser) {
      try {
        const parsedUser = JSON.parse(savedUser);
        setUser(parsedUser);
        setToken(savedToken);
      } catch (error) {
        console.error('Invalid stored user data:', error);
        localStorage.removeItem('token');
        localStorage.removeItem('user');
      }
    }

    setInitializing(false);
  }, []);

  const handleLogin = (userData, authToken) => {
    setUser(userData);
    setToken(authToken);
  };

  const handleLogout = () => {
    setUser(null);
    setToken(null);
  };

  if (initializing) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <RefreshCw className="w-8 h-8 animate-spin text-blue-500" />
      </div>
    );
  }

  if (!user || !token) {
    return <Login onLogin={handleLogin} />;
  }

  return <Dashboard user={user} token={token} onLogout={handleLogout} />;
};

export default App;